const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const playerId = '20000000-0000-4000-8000-000000000003';
const profileKey = 'handoff';
const screenshotDirectory = '../.tmp/pikipick-e2e-root-cause-child003';

function readConfirmedProblem(item) {
  return item?.configuration?.current_problem ?? item?.configuration?.first_problem;
}

async function readTeacherPlan(page, localDate) {
  return page.evaluate(async ({ id, date }) => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? '';
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${id}/plans/${date}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return { status: response.status, plan: response.ok ? await response.json() : null };
  }, { id: playerId, date: localDate });
}

async function readParticipantPlan(page, localDate) {
  return page.evaluate(async ({ id, date }) => {
    const handoff = JSON.parse(sessionStorage.getItem('pikipick.institution-play.v1') ?? 'null');
    if (!handoff?.token) throw new Error('Institution capability was not restored');
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${id}/plans/${date}`, {
      headers: { 'X-Institution-Play-Token': handoff.token }, cache: 'no-store',
    });
    return { status: response.status, plan: response.ok ? await response.json() : null };
  }, { id: playerId, date: localDate });
}

async function waitForPersistedPlanEditor(page) {
  await expect(page.locator('#teacher-daily-plan-title')).toHaveText('오늘의 놀이 계획', { timeout: 20000 });
  await expect(page.locator('.teacher-lms__card--wide [role="status"]'))
    .toContainText('저장된 오늘의 계획을 불러왔어요.', { timeout: 20000 });
}

async function submitCountingAnswer(page, value, expectedStatus = [200, 201]) {
  const eventResponse = page.waitForResponse(response =>
    /\/api\/sessions\/[^/]+\/events$/.test(new URL(response.url()).pathname)
      && response.request().method() === 'POST');
  await page.getByRole('button', { name: String(value), exact: true }).click();
  const response = await eventResponse;
  expect(expectedStatus).toContain(response.status());
  await expect(page.locator('.learning-feedback')).toBeVisible();
  return response;
}

test('수동 계획 두 놀이를 저장·복원·완료하고 교사 기록과 대조한다', async ({ page }) => {
  test.setTimeout(180000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');

  const profile = page.locator(`[data-review-profile="${profileKey}"]`);
  await expect(profile).toBeVisible();
  await profile.getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
  const planRegion = page.getByRole('region', { name: '오늘의 놀이 계획' });
  await expect(planRegion).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('heading', { name: '오늘의 놀이 계획', exact: true })).toBeVisible({ timeout: 15000 });
  await expect(planRegion.getByRole('status')).toContainText('저장된 오늘의 계획을 불러왔어요.', { timeout: 15000 });

  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  let existing = await readTeacherPlan(page, localDate);
  const beforeBadges = await page.evaluate(async id => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? '';
    const response = await fetch(`/__isolated_api/api/teacher/children/${id}/dashboard?days=30`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Dashboard before plan: ${response.status}`);
    return await response.json();
  }, playerId);
  const baselineAttempts = beforeBadges.summary.attempts;
  fs.mkdirSync(path.resolve(process.cwd(), screenshotDirectory), { recursive: true });
  if (existing.status === 200 && existing.plan.items.length === 2
      && existing.plan.items.every(item => item.status === 'completed')) {
    expect(existing.plan.data_origin).toBe('synthetic');
    const activityCatalog = await page.evaluate(async () => {
      const response = await fetch('/__isolated_api/api/activities', { cache: 'no-store' });
      return response.ok ? response.json() : null;
    });
    const activitySlugByVersion = new Map(activityCatalog.activities.flatMap(activity =>
      activity.versions.map(version => [version.id, activity.slug])));
    expect(existing.plan.items.map(item => activitySlugByVersion.get(item.activity_version_id)))
      .toEqual(['finger-count', 'number-play']);
    const evidence = beforeBadges.execution_evidence.items.filter(item =>
      existing.plan.items.some(planItem => planItem.id === item.item_id));
    expect(evidence.map(item => item.status)).toEqual(['completed', 'completed']);
    expect(evidence[0].attempt_count).toBeGreaterThanOrEqual(3);
    expect(evidence[0].support_event_count).toBe(2);
    expect(evidence[1].attempt_count).toBeGreaterThanOrEqual(1);
    await page.goto(`/__review/teacher/${playerId}`);
    await expect(page.getByTestId('isolated-institution-dashboard')).toBeVisible();
    await waitForPersistedPlanEditor(page);
    await expect(page.locator('form select').first()).toBeDisabled();
    await expect(page.locator('form fieldset').first().locator('input').first()).toBeDisabled();
    await expect(page.locator('form button[type="submit"]')).toBeDisabled();
    const countEvidence = page.locator('.teacher-lms__execution-item').filter({ hasText: '수 세기 놀이' }).first();
    await expect(countEvidence).toContainText('도움 이벤트');
    await page.screenshot({ path: path.resolve(process.cwd(), `${screenshotDirectory}/teacher-records-pc-1440x900.png`), fullPage: true });
    console.log(JSON.stringify({ playerId, planId: existing.plan.id, replayedCompletedPlan: true,
      statuses: existing.plan.items.map(item => item.status), attempts: evidence.map(item => item.attempt_count),
      supportEvents: evidence[0].support_event_count, dataOrigin: existing.plan.data_origin, screenshotDirectory }));
    return;
  }
  if (existing.status === 404) {
    await page.getByLabel('놀이 분량 설정').selectOption('manual');
    const required = page.getByRole('group', { name: '오늘 진행할 필수 놀이' });
    let hasCounting = false;
    let hasNumber = false;
    for (const label of await required.locator('label').all()) {
      const text = await label.innerText();
      const checkbox = label.locator('input[type="checkbox"]');
      const selected = text.includes('수 세기 놀이') || text.includes('숫자 놀이');
      if (text.includes('수 세기 놀이')) hasCounting = true;
      if (text.includes('숫자 놀이')) hasNumber = true;
      await checkbox.setChecked(selected);
    }
    expect(hasCounting && hasNumber).toBeTruthy();
    await page.getByLabel('수 세기 놀이 라운드 분량').fill('1');
    await page.getByLabel('숫자 놀이 라운드 분량').fill('1');
    const savePlanButton = page.getByRole('button', { name: '오늘의 계획 저장' });
    await expect(savePlanButton).toBeEnabled();
    await savePlanButton.scrollIntoViewIfNeeded();
    // The persistent review page keeps the animated Piki visible above the form;
    // after confirming the real submit control is enabled, dispatch the user click
    // without waiting for the unrelated character animation to become still.
    await savePlanButton.click({ force: true });
    await expect(planRegion.getByRole('status')).toContainText('계획을 저장했어요');
    existing = await readTeacherPlan(page, localDate);
  }
  expect(existing.status).toBe(200);
  expect(existing.plan.data_origin).toBe('synthetic');
  const activityCatalog = await page.evaluate(async () => {
    const response = await fetch('/__isolated_api/api/activities', { cache: 'no-store' });
    return response.ok ? response.json() : null;
  });
  const activitySlugByVersion = new Map(activityCatalog.activities.flatMap(activity =>
    activity.versions.map(version => [version.id, activity.slug])));
  expect(existing.plan.items.map(item => activitySlugByVersion.get(item.activity_version_id)))
    .toEqual(['finger-count', 'number-play']);
  expect(existing.plan.items.every(item => item.configuration.adjustment_mode === 'manual'
    && item.configuration.round_limit === 1)).toBeTruthy();
  const planId = existing.plan.id;

  await page.screenshot({ path: path.resolve(process.cwd(), `${screenshotDirectory}/plan-pc-1440x900.png`), fullPage: true });
  await page.setViewportSize({ width: 720, height: 900 });
  const planViewport = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(planViewport.scrollWidth).toBeLessThanOrEqual(planViewport.width);
  await page.screenshot({ path: path.resolve(process.cwd(), `${screenshotDirectory}/plan-tablet-720x900.png`), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
  await page.waitForURL('**/play');
  await page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' }).click({ force: true });
  await page.getByRole('button', { name: '오늘의 놀이 시작' }).click();
  const countingCard = page.locator('.activity-card[data-activity-id="FINGER_COUNT"]');
  await expect(countingCard).toHaveAttribute('aria-label', /놀이 시작/);
  await countingCard.click();
  await expect(page.getByRole('heading', { name: '수 세기 놀이' })).toBeVisible();
  await expect(page.locator('.counting-items')).toBeVisible();

  await page.setViewportSize({ width: 720, height: 900 });
  const gameViewport = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(gameViewport.scrollWidth).toBeLessThanOrEqual(gameViewport.width);
  await page.screenshot({ path: path.resolve(process.cwd(), `${screenshotDirectory}/counting-tablet-720x900.png`), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  const target = Number((await page.locator('.counting-items').getAttribute('aria-label')).match(/\d+/)?.[0]);
  expect(Number.isInteger(target)).toBeTruthy();
  const wrong = Number(await page.locator('.learning-choice--number').evaluateAll((nodes, correct) =>
    nodes.map(node => Number(node.textContent)).find(value => value !== correct), target));
  expect(Number.isInteger(wrong)).toBeTruthy();
  const firstProblem = readConfirmedProblem((await readParticipantPlan(page, localDate)).plan.items[0]);
  expect(firstProblem).toBeTruthy();
  const firstRoundId = firstProblem.round_id ?? firstProblem.roundId;

  for (let index = 0; index < 2; index += 1) {
    await submitCountingAnswer(page, wrong);
    await page.getByRole('button', { name: '다음 놀이' }).click();
    await expect(page.locator('.counting-items')).toHaveAttribute('aria-label', new RegExp(`${target}개의 사물`));
  }
  const hintButton = page.getByRole('button', { name: '도움 보기' });
  await expect(hintButton).toBeEnabled();
  const supportResponse = page.waitForResponse(response =>
    new URL(response.url()).pathname.endsWith(`/rounds/${firstRoundId}/support`)
      && response.request().method() === 'POST');
  await hintButton.click();
  expect((await supportResponse).status()).toBe(200);
  await expect(page.locator('.learning-question .learning-hint')).toContainText('반짝이는 사물을 톡톡 눌러 세어 봐요');

  await page.reload();
  await expect(page.locator('.counting-items')).toBeVisible({ timeout: 25000 });
  await expect(page.getByRole('button', { name: '힌트 닫기' })).toBeVisible();
  await expect(page.locator('.learning-question .learning-hint')).toContainText('반짝이는 사물을 톡톡 눌러 세어 봐요');
  let restored = await readParticipantPlan(page, localDate);
  let currentProblem = readConfirmedProblem(restored.plan.items[0]);
  expect(currentProblem.round_id ?? currentProblem.roundId).toBe(firstRoundId);
  expect(currentProblem.help_state.hint_open ?? currentProblem.helpState?.hintOpen).toBe(true);

  const closeResponse = page.waitForResponse(response =>
    new URL(response.url()).pathname.endsWith(`/rounds/${firstRoundId}/support`)
      && response.request().method() === 'POST');
  await page.getByRole('button', { name: '힌트 닫기' }).click();
  expect((await closeResponse).status()).toBe(200);
  await expect(page.getByRole('button', { name: '도움 보기' })).toBeVisible();
  restored = await readParticipantPlan(page, localDate);
  currentProblem = readConfirmedProblem(restored.plan.items[0]);
  expect(currentProblem.help_state.hint_open ?? currentProblem.helpState?.hintOpen).toBe(false);

  let mockedFailures = 0;
  const eventRoute = '**/__isolated_api/api/sessions/*/events';
  await page.route(eventRoute, async route => {
    if (mockedFailures < 2) {
      mockedFailures += 1;
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"isolated E2E transient failure"}' });
      return;
    }
    await route.continue();
  });
  const firstFailedEvent = await submitCountingAnswer(page, target, [503]);
  expect(firstFailedEvent.status()).toBe(503);
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: '다음 놀이' }).click();
  await expect(page.getByRole('alert')).toContainText('다음 놀이를 준비하지 못했어요');
  expect(mockedFailures).toBe(2);
  const blockedPlan = await readParticipantPlan(page, localDate);
  expect(blockedPlan.plan.items.map(item => item.status)).toEqual(['in_progress', 'pending']);
  expect(blockedPlan.plan.items[0].round_progress?.completed ?? blockedPlan.plan.items[0].roundProgress?.completed).toBe(0);
  await page.unroute(eventRoute);

  const confirmedRetry = page.waitForResponse(response =>
    /\/api\/sessions\/[^/]+\/events$/.test(new URL(response.url()).pathname)
      && response.request().method() === 'POST' && response.status() >= 200 && response.status() < 300);
  await page.getByRole('button', { name: '다음 놀이' }).click();
  expect((await confirmedRetry).status()).toBe(201);
  await expect(page.getByRole('heading', { name: '숫자 놀이' })).toBeVisible({ timeout: 25000 });
  await expect(page.locator('.learning-question--number')).toBeVisible();

  let secondCompleted = false;
  let secondAttempts = 0;
  const options = await page.locator('.learning-choice--number').allTextContents();
  for (const option of options) {
    if (secondCompleted) break;
    secondAttempts += 1;
    await submitCountingAnswer(page, Number(option));
    secondCompleted = await page.locator('.learning-feedback').evaluate(element => element.classList.contains('is-correct'));
    if (!secondCompleted) await page.getByRole('button', { name: '다음 놀이' }).click();
  }
  expect(secondCompleted).toBeTruthy();
  await page.getByRole('button', { name: '다음 놀이' }).click();
  await expect(page.getByRole('heading', { name: '오늘의 놀이를 모두 마쳤어요!' })).toBeVisible({ timeout: 25000 });
  await page.screenshot({ path: path.resolve(process.cwd(), `${screenshotDirectory}/completed-pc-1440x900.png`), fullPage: true });

  const finalPlanResponse = await readTeacherPlan(page, localDate);
  expect(finalPlanResponse.status).toBe(200);
  expect(finalPlanResponse.plan.id).toBe(planId);
  expect(finalPlanResponse.plan.items.map(item => item.status)).toEqual(['completed', 'completed']);
  const dashboard = await page.evaluate(async id => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? '';
    const response = await fetch(`/__isolated_api/api/teacher/children/${id}/dashboard?days=30`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return { status: response.status, data: response.ok ? await response.json() : null };
  }, playerId);
  expect(dashboard.status).toBe(200);
  const executionItems = dashboard.data.execution_evidence.items.filter(item =>
    finalPlanResponse.plan.items.some(planItem => planItem.id === item.item_id));
  expect(executionItems.map(item => item.status)).toEqual(['completed', 'completed']);
  expect(executionItems[0].attempt_count).toBe(3);
  expect(executionItems[0].support_event_count).toBe(2);
  expect(executionItems[1].attempt_count).toBe(secondAttempts);
  expect(dashboard.data.summary.attempts).toBeGreaterThan(baselineAttempts);
  await page.goto(`/__review/teacher/${playerId}`);
  await expect(page.getByTestId('isolated-institution-dashboard')).toBeVisible();
  await waitForPersistedPlanEditor(page);
  const countEvidence = page.locator('.teacher-lms__execution-item').filter({ hasText: '수 세기 놀이' }).first();
  await expect(countEvidence).toContainText('도움 이벤트');
  await page.screenshot({ path: path.resolve(process.cwd(), `${screenshotDirectory}/teacher-records-pc-1440x900.png`), fullPage: true });

  console.log(JSON.stringify({ playerId, planId, itemIds: finalPlanResponse.plan.items.map(item => item.id),
    statuses: finalPlanResponse.plan.items.map(item => item.status),
    attempts: executionItems.map(item => item.attempt_count), supportEvents: executionItems[0].support_event_count,
    dataOrigin: finalPlanResponse.plan.data_origin, screenshotDirectory }));
});
