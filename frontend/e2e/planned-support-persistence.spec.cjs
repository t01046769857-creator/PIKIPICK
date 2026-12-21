const { test, expect } = require('@playwright/test');

const playerId = '20000000-0000-4000-8000-000000000010';

test('planned child help is server-recorded, restored after reload, and visible to the teacher', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');

  const profile = page.locator('[data-review-profile="support-persistence-final"]');
  await expect(profile).toContainText('도움 기록 최종 복원 검수 아동');
  await profile.getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
  await expect(page.getByRole('region', { name: '오늘의 놀이 계획' })).toBeVisible({ timeout: 20000 });

  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const requestPlan = async () => page.evaluate(async ({ id, localDate }) => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? '';
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${id}/plans/${localDate}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return { status: response.status, plan: response.ok ? await response.json() : null };
  }, { id: playerId, localDate: date });

  let before = await requestPlan();
  if (before.status === 404) {
    const requiredActivities = page.locator('form fieldset').first().locator('input[type="checkbox"]:checked');
    await expect(requiredActivities).toHaveCount(2);
    const roundLimitInputs = page.getByLabel(/라운드 분량/);
    for (let index = 0; index < await roundLimitInputs.count(); index += 1) {
      await roundLimitInputs.nth(index).fill('1');
    }
    const savePlan = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/plans')
      && response.request().method() === 'POST');
    await page.locator('form button[type="submit"]').click();
    expect((await savePlan).status()).toBe(201);
    before = await requestPlan();
  }
  expect(before.status).toBe(200);
  expect(before.plan.data_origin).toBe('synthetic');
  const activityCatalog = await page.evaluate(async () => {
    const response = await fetch('/__isolated_api/api/activities', { cache: 'no-store' });
    return response.ok ? response.json() : null;
  });
  const countingVersion = activityCatalog?.activities.find(activity => activity.slug === 'finger-count')?.versions[0]?.id;
  expect(countingVersion).toBeTruthy();
  expect(before.plan.items).toHaveLength(2);
  const counting = before.plan.items.find(item => item.activity_version_id === countingVersion);
  expect(counting).toBeTruthy();
  expect(counting.activity_version_id).toBe(countingVersion);

  await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
  await page.waitForURL('**/play');
  await page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' }).click({ force: true });
  await page.getByRole('button', { name: '오늘의 놀이 시작' }).click();
  const guidanceHelp = page.getByRole('button', { name: '피키에게 놀이 도움 요청' });
  await expect(guidanceHelp).toBeVisible({ timeout: 15000 });
  const guidanceDialog = page.locator('.daily-guidance__panel');
  if (!(await guidanceDialog.isVisible())) await guidanceHelp.click();
  await expect(guidanceDialog).toBeVisible();
  await guidanceDialog.getByRole('button', { name: '놀이할래요' }).click();
  await expect(guidanceDialog).toHaveCount(0, { timeout: 10000 });
  const countingCard = page.locator('.activity-card[data-activity-id="FINGER_COUNT"]');
  await expect(countingCard).toHaveAttribute('aria-label', /놀이 시작/);
  await countingCard.click();
  await expect(page.locator('.counting-items')).toBeVisible({ timeout: 20000 });

  const token = await page.evaluate(() => JSON.parse(sessionStorage.getItem('pikipick.institution-play.v1') ?? 'null')?.token);
  expect(typeof token).toBe('string');
  const storedGuidance = await page.evaluate(async ({ id, playToken }) => {
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${id}/guidance/finger-count/1.0.0`, {
      headers: { 'X-Institution-Play-Token': playToken }, cache: 'no-store',
    });
    return response.ok ? response.json() : null;
  }, { id: playerId, playToken: token });
  expect(storedGuidance).toMatchObject({ player_id: playerId, feature: 'finger-count',
    version: '1.0.0', tutorial_completed: true });
  const getChildPlan = async () => page.evaluate(async ({ id, localDate, playToken }) => {
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${id}/plans/${localDate}`, {
      headers: { 'X-Institution-Play-Token': playToken }, cache: 'no-store',
    });
    return response.ok ? await response.json() : null;
  }, { id: playerId, localDate: date, playToken: token });

  let currentPlan = await getChildPlan();
  const firstItem = currentPlan.items.find(item => item.id === counting.id);
  const confirmedProblem = firstItem.configuration.current_problem ?? firstItem.configuration.first_problem;
  expect(confirmedProblem.round_id).toBeTruthy();
  const existingHelp = confirmedProblem.help_state?.actual_hint_shown === true;
  if (!existingHelp) {
    const supportResponse = page.waitForResponse(response =>
      new URL(response.url()).pathname.endsWith(`/rounds/${confirmedProblem.round_id}/support`)
      && response.request().method() === 'POST');
    await page.getByRole('button', { name: '도움 보기' }).click();
    const response = await supportResponse;
    expect(response.status()).toBe(200);
    expect((await response.json()).recorded).toBe(true);
    await expect(page.getByText(/반짝이는 사물을 톡톡 눌러 세어 봐요/)).toBeVisible();
  }

  await page.reload();
  await expect(page.locator('.counting-items')).toBeVisible({ timeout: 25000 });
  await expect(page.getByRole('button', { name: '힌트 닫기' })).toBeVisible();
  await expect(page.getByText(/반짝이는 사물을 톡톡 눌러 세어 봐요/)).toBeVisible();
  currentPlan = await getChildPlan();
  const restoredItem = currentPlan.items.find(item => item.id === counting.id);
  const restoredProblem = restoredItem.configuration.current_problem ?? restoredItem.configuration.first_problem;
  expect(restoredProblem.help_state.actual_hint_shown).toBe(true);
  expect(restoredProblem.help_state.hint_open).toBe(true);
  expect(Number.isSafeInteger(restoredProblem.help_state.active_elapsed_ms)).toBe(true);

  const dashboard = await page.evaluate(async ({ id }) => {
    const teacherToken = sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? '';
    const response = await fetch(`/__isolated_api/api/teacher/children/${id}/dashboard?days=30`, {
      headers: { Authorization: `Bearer ${teacherToken}` }, cache: 'no-store',
    });
    return { status: response.status, data: response.ok ? await response.json() : null };
  }, { id: playerId });
  expect(dashboard.status).toBe(200);
  const evidence = dashboard.data.execution_evidence.items.find(item => item.item_id === counting.id);
  expect(evidence).toMatchObject({ data_origin: 'synthetic', support_event_count: 1, hint_round_count: 1,
    timed_round_count: 1, time_measurement: 'checkpointed_foreground' });
  console.log(`synthetic child=${playerId}; plan=${before.plan.id}; item=${counting.id}; round=${confirmedProblem.round_id}; support=${JSON.stringify(evidence)}`);
});


test('teacher review page renders persisted execution evidence', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/teacher/login');
  await page.locator('input[type="email"]').fill('teacher.fixture@example.invalid');
  await page.locator('input[type="password"]').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');
  await page.goto('/__review/teacher/' + playerId);

  const dashboard = page.getByTestId('isolated-institution-dashboard');
  await expect(dashboard).toBeVisible();
  const evidence = dashboard.locator('.teacher-lms__execution-item').first();
  await expect(evidence).toBeVisible({ timeout: 20000 });
  await expect(evidence).toContainText('합성 검수 기록');
  await expect(evidence).toContainText('도움 이벤트');
  await expect(evidence).toContainText('독립 수행 시도');
  await expect(evidence).toContainText('도움 뒤 수행');
  await expect(evidence).toContainText('도움 구분 근거 없음');
});
