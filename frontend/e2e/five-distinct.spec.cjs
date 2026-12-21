const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

const policy = 'synthetic-only-five-distinct-v1';
const child = '20000000-0000-4000-8000-000000000012';
const base = '/__isolated_api/api';
const plans = base + '/v1/daily/children/' + child + '/plans';

test('five distinct questions across two sessions change only the next confirmed problem', async ({ page, browser, baseURL }, info) => {
  test.skip(baseURL !== 'http://127.0.0.1:5186' || !process.env.PIKIPICK_REVIEW_FIXTURE_PASSWORD,
    'Opt in with the local fixture on the isolated persistent server');
  test.setTimeout(180000);
  const identity = await page.request.get('http://127.0.0.1:8016/__isolated_identity');
  expect(await identity.json()).toMatchObject({ data_origin: 'synthetic', mode: 'isolated-file-v1' });
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  async function login(tab) {
    await tab.goto('/teacher/login');
    await tab.getByLabel('이메일').fill('teacher.fixture@example.invalid');
    await tab.getByLabel('비밀번호').fill(process.env.PIKIPICK_REVIEW_FIXTURE_PASSWORD);
    await tab.getByRole('button', { name: '로그인' }).click();
    await tab.waitForURL('**/teacher/dashboard');
    await expect(tab.locator('[data-review-profile="five-distinct"]')).toBeVisible();
  }
  await login(page);
  const headers = { Authorization: 'Bearer ' + await page.evaluate(() =>
    sessionStorage.getItem('pikipick.teacher.access-token.v1')) };
  const readPlan = async () => {
    const result = await page.request.get(plans + '/' + date, { headers });
    if (result.status() === 404) return null;
    expect(result.status()).toBe(200);
    const plan = await result.json();
    expect(plan.data_origin).toBe('synthetic');
    return plan;
  };
  const priorPlan = await readPlan();
  const catalog = await (await page.request.get(base + '/activities')).json();
  const activity = catalog.activities.find(a => a.slug === 'finger-count');
  const version = activity.versions[0].id;
  // The existing teacher API carries test-only bounds and a simulated eligibility
  // check for the specific next rule. No response or decision is mocked.
  let planId = priorPlan?.id;
  let item = priorPlan?.items[0]?.id;
  if (priorPlan) {
    expect(priorPlan.items).toHaveLength(1);
    expect(priorPlan.items[0].configuration).toMatchObject({ adjustment_mode: 'manual', round_limit: 6,
      synthetic_difficulty: { policy_version: policy, teacher_range: [1, 2], prerequisite_rules: ['count-11-20'] } });
  } else {
    planId = randomUUID();
    const save = await page.request.post(plans, { headers, data: {
      plan_id: planId, local_date: date, max_child_added: 0, allowed_activity_version_ids: [],
      activities: [{ activity_version_id: version, configuration: {
        adjustment_mode: 'manual', round_limit: 6, synthetic_difficulty: {
          policy_version: policy, teacher_range: [1, 2], prerequisite_rules: ['count-11-20'],
        },
      } }],
    } });
    expect(save.status()).toBe(201);
    item = (await save.json()).items[0].id;
  }
  const readItem = async () => {
    const plan = await readPlan();
    expect(plan.id).toBe(planId);
    expect(plan.items[0].id).toBe(item);
    expect(plan.items[0].configuration.round_limit).toBe(6);
    return plan.items[0];
  };
  const sessions = new Set();
  const events = [];
  async function start(tab) {
    await tab.locator('[data-review-profile="five-distinct-retry"]').getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
    await tab.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
    await tab.waitForURL('**/play');
    await tab.getByRole('button', { name: '피키 손을 눌러 놀이 시작' }).click({ force: true });
    await tab.getByRole('button', { name: '오늘의 놀이 시작' }).click();
    const started = tab.waitForResponse(r => r.url().endsWith('/api/sessions') && r.request().method() === 'POST');
    await tab.locator('[data-activity-id="FINGER_COUNT"]').click();
    const response = await started;
    expect(response.status()).toBe(201);
    sessions.add((await response.json()).id);
    await expect(tab.locator('.counting-items')).toBeVisible({ timeout: 25000 });
  }
  async function solve(tab, ordinal) {
    const level = ordinal === 6 ? 2 : 1;
    const index = ordinal === 6 ? 0 : ordinal - 1;
    const problemId = 'count-' + level + '-' + index;
    const current = await readItem();
    const setting = current.configuration.current_problem ?? current.configuration.first_problem;
    expect(setting).toMatchObject({ round_ordinal: ordinal, level, problem_index: index, policy_version: policy });
    const question = tab.locator('.counting-items');
    await expect(question).toBeVisible({ timeout: 20000 });
    await expect(tab.locator('.learning-progress-summary')).toContainText(level + '단계');
    const answer = Number((await question.getAttribute('aria-label')).match(/\d+/)[0]);
    expect(answer).toBe([1, 4, 7, 10, 2, 13][ordinal - 1]);
    await expect(question.locator('button')).toHaveCount(answer);
    if (ordinal === 2) {
      await tab.getByRole('button', { name: '도움 보기' }).click();
      await expect(tab.getByRole('button', { name: '힌트 닫기' })).toBeEnabled();
    }
    if (ordinal === 6) await tab.screenshot({ path: info.outputPath('confirmed-level-2.png') });
    const submitted = tab.waitForResponse(r => r.url().endsWith('/events') && r.request().method() === 'POST'
      && r.request().postDataJSON().event_type === 'round_result');
    await tab.getByRole('button', { name: String(answer), exact: true }).click();
    const response = await submitted;
    expect(response.status()).toBe(201);
    const body = response.request().postDataJSON();
    expect(body.details).toMatchObject({ problem_id: problemId, level, used_hint: ordinal === 2 });
    expect(body.success).toBe(true);
    const event = (await response.json()).id;
    events.push(event);
    console.log({ ordinal, problemId, event, decision: setting.decision_id, level, answer });
    await expect(tab.locator('.learning-feedback.is-correct')).toBeVisible();
    return response;
  }
  async function next(tab) {
    await tab.locator('.learning-feedback .primary').click();
    await expect(tab.locator('.counting-items')).toBeVisible({ timeout: 20000 });
  }
  await start(page);
  await solve(page, 1);
  await next(page);
  const second = await solve(page, 2);
  // Explicitly end the first transport session, then acquire a new teacher
  // lease in a clean browser context. Do not edit the database or local queue.
  const end = await page.request.post(second.url(), {
    headers: { Authorization: await second.request().headerValue('authorization') },
    data: { client_event_id: randomUUID(), sequence: second.request().postDataJSON().sequence + 1,
      event_type: 'session_ended', occurred_at: new Date().toISOString(), details: {} },
  });
  expect(end.status()).toBe(201);
  expect((await readItem()).status).toBe('paused');
  const resumed = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
  try {
    await login(resumed);
    await start(resumed);
    expect(sessions.size).toBe(2);
    for (const ordinal of [3, 4]) {
      await solve(resumed, ordinal);
      await next(resumed);
    }
    const fifth = await solve(resumed, 5);
    const confirmed = (await readItem()).configuration.current_problem;
    expect(confirmed).toMatchObject({ level: 2, problem_index: 0, round_ordinal: 6,
      source_event_id: events[4], applied: false, policy_version: policy,
      recommendation: { independent: 4, support: 1, observation_count: 5, previous_level: 1,
        confirmed_level: 2, policy_validation: { accepted: true }, sample_event_ids: [...events].reverse() } });
    const replay = await resumed.request.fetch(fifth.request());
    expect(replay.status()).toBe(200);
    expect((await readItem()).configuration.current_problem).toEqual(confirmed);
    await next(resumed);
    await expect(resumed.locator('.counting-items')).toHaveAttribute('aria-label', '13개의 사물');
    await resumed.reload();
    await expect(resumed.locator('.counting-items')).toHaveAttribute('aria-label', '13개의 사물', { timeout: 20000 });
    expect((await readItem()).configuration.current_problem).toEqual(confirmed);
    await solve(resumed, 6);
    const finished = await readItem();
    expect(finished.status).toBe('completed');
    expect(finished.round_progress).toEqual({ confirmed: 6, completed: 6, remaining: 0 });
    const receipt = finished.configuration.decision_history.at(-1);
    expect(receipt).toMatchObject({ decision_id: confirmed.decision_id, applied: true, applied_event_id: events[5],
      recommendation: { application_state: 'result_received', applied: true } });
    console.log({ planId, item, sessions: [...sessions], receipt });
    await resumed.locator('.learning-feedback .primary').click();
    await expect(resumed.getByRole('heading', { name: '오늘의 놀이를 모두 마쳤어요!' })).toBeVisible({ timeout: 20000 });
  } finally {
    await resumed.close();
  }
});
