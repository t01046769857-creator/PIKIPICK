const { test, expect } = require('@playwright/test');

const freshPlayerId = '20000000-0000-4000-8000-000000000001';

async function readPlayRecords(page, playerId) {
  return page.evaluate(async (id) => {
    const response = await fetch('/__isolated_api/api/__isolated/records', { credentials: 'include' });
    if (!response.ok) throw new Error(`records:${response.status}`);
    const data = await response.json();
    return data.sessions.filter(session => session.player_id === id);
  }, playerId);
}

test('assigned child: teacher plan, actual RPS result, next activity handoff and dashboard', async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');

  const freshProfile = page.locator('[data-review-profile="fresh"]');
  await expect(freshProfile).toBeVisible();
  await freshProfile.getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
  await expect(page.getByLabel('가위바위보 횟수')).toBeVisible({ timeout: 20000 });
  const planResponsePromise = page.waitForResponse(response =>
    response.request().method() === 'GET' && /\/api\/v1\/daily\/children\/[^/]+\/plans\//.test(response.url()));
  await page.getByRole('button', { name: '계획 확인' }).click();
  const planResponse = await planResponsePromise;
  const plannedItems = page.locator('.teacher-lms__card ol li');
  if (!planResponse.ok()) {
    await page.getByLabel('가위바위보 횟수').fill('1');
    await page.getByLabel('수 세기 횟수').fill('1');
    await page.getByRole('button', { name: '계획 만들기' }).click();
    await expect(page.getByText('격리 검수 계획을 정식 일일 계획 API에 저장했어요.')).toBeVisible();
  }
  await expect(plannedItems).toHaveCount(2);

  if (await plannedItems.nth(0).textContent().then(text => text?.includes('pending') ?? false)) {
    await expect(plannedItems.nth(1)).toContainText('pending');
    await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
    await page.waitForURL('**/play/games');
    await expect(page.locator('.activity-card[data-activity-id="RPS"]')).toBeVisible();
    await expect(page.locator('.activity-card[data-activity-id="FINGER_COUNT"]')).toHaveCount(0);
    await page.locator('.activity-card[data-activity-id="RPS"]').click();
    await page.locator('[data-mode="WIN"]').click();

    let sessionId;
    let earnedSuccess = false;
    for (let attempt = 0; attempt < 12 && !earnedSuccess; attempt += 1) {
      if (attempt > 0) await page.getByRole('button', { name: '다시 하기' }).click();
      const before = await readPlayRecords(page, freshPlayerId);
      const previousCount = sessionId
        ? before.find(item => item.id === sessionId)?.events.filter(event => event.type === 'round_result').length ?? 0
        : 0;
      await page.locator('.gesture-button').first().click();
      await expect.poll(async () => {
        const current = await readPlayRecords(page, freshPlayerId);
        const session = sessionId
          ? current.find(item => item.id === sessionId)
          : current.find(item => item.activity === 'rock-paper-scissors' && item.status === 'active');
        if (!session) return 0;
        sessionId = session.id;
        return session.events.filter(event => event.type === 'round_result').length;
      }, { timeout: 15000 }).toBeGreaterThan(previousCount);
      const after = await readPlayRecords(page, freshPlayerId);
      const latest = after.find(item => item.id === sessionId)?.events.filter(event => event.type === 'round_result').at(-1);
      earnedSuccess = latest?.success === true;
    }
    expect(earnedSuccess).toBe(true);

    await page.getByRole('button', { name: '이전 화면' }).click();
    await expect.poll(async () => {
      const sessions = await readPlayRecords(page, freshPlayerId);
      return sessions.find(session => session.id === sessionId)?.events.some(event => event.type === 'session_ended') ?? false;
    }, { timeout: 20000 }).toBe(true);
    for (let step = 0; step < 8 && !page.url().includes('/__review/teacher/'); step += 1) {
      await page.getByRole('button', { name: '이전 화면' }).click();
    }
    await expect(page).toHaveURL(/\/__review\/teacher\//, { timeout: 20000 });
  } else {
    await expect(plannedItems.nth(0)).toContainText('completed');
    await expect(plannedItems.nth(1)).toContainText('pending');
    const sessions = await readPlayRecords(page, freshPlayerId);
    expect(sessions.some(session => session.activity === 'rock-paper-scissors'
      && session.events.some(event => event.type === 'round_result' && event.success === true)
      && session.events.some(event => event.type === 'session_ended'))).toBe(true);
  }

  await page.getByRole('button', { name: '계획 확인' }).click();
  await expect(page.locator('.teacher-lms__card ol li').nth(0)).toContainText('completed');
  await expect(page.locator('.teacher-lms__card ol li').nth(1)).toContainText('pending');
  await expect(page.locator('.teacher-lms__summary')).toContainText('참여 세션');
  await expect(page.locator('.teacher-lms__summary')).toContainText('시도');

  await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
  await page.waitForURL('**/play/learning?game=COUNTING');
  await expect(page.getByRole('heading', { name: '수 세기 놀이' })).toBeVisible();
});
