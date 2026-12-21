const { test, expect } = require('@playwright/test');

const freshPlayerId = '20000000-0000-4000-8000-000000000001';

test('persistent review: teacher saves and reloads the child plan through the formal API', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');
  await expect(page.getByText('로컬 파일에 저장')).toBeVisible();

  const freshProfile = page.locator('[data-review-profile="fresh"]');
  await expect(freshProfile).toBeVisible();
  await expect(freshProfile).toContainText('획득 배지 0개 · 해금 테마 0/5');
  await freshProfile.getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
  await expect(page.locator('#teacher-daily-plan-title')).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('heading', { name: '계획 기능 상태를 확인할 수 없어요' })).toHaveCount(0);

  const planSaveStatus = page.locator('.teacher-lms__card p[role="status"]');
  if (await planSaveStatus.filter({ hasText: '저장된 오늘의 계획을 불러왔어요.' }).count() === 0) {
    const required = page.getByRole('group', { name: '오늘 진행할 필수 놀이' });
    const selected = ['수 세기 놀이', '피키와 가위바위보'];
    for (const checkbox of await required.getByRole('checkbox').all()) {
      const label = await checkbox.locator('xpath=..').innerText();
      const shouldBeChecked = selected.some(name => label.startsWith(name));
      if ((await checkbox.isChecked()) !== shouldBeChecked) {
        if (shouldBeChecked) await checkbox.check();
        else await checkbox.uncheck();
      }
    }
    await expect(page.getByRole('button', { name: '오늘의 계획 저장' })).toBeEnabled();
    const saveResponse = page.waitForResponse(response =>
      response.request().method() === 'POST' && /\/api\/v1\/daily\/children\/[^/]+\/plans$/.test(response.url()));
    await page.getByRole('button', { name: '오늘의 계획 저장' }).click();
    const response = await saveResponse;
    expect(response.status()).toBe(201);
    await expect(planSaveStatus).toContainText('오늘의 놀이 계획을 저장했어요.');
  }

  const order = page.getByRole('list', { name: '오늘의 놀이 순서' });
  if (!(await order.getByRole('listitem').first().innerText()).startsWith('1. 피키와 가위바위보')) {
    await page.getByRole('button', { name: '2번째 놀이 위로' }).click();
    const revisionResponse = page.waitForResponse(response =>
      response.request().method() === 'PUT' && /\/api\/v1\/daily\/children\/[^/]+\/plans\/[^/]+$/.test(response.url()));
    await page.getByRole('button', { name: '계획 수정 저장' }).click();
    expect((await revisionResponse).status()).toBe(200);
  }

  const persisted = await page.evaluate(async (playerId) => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1');
    const dateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts();
    const date = `${dateParts.find(part => part.type === 'year')?.value}-${dateParts.find(part => part.type === 'month')?.value}-${dateParts.find(part => part.type === 'day')?.value}`;
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${playerId}/plans/${date}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return { status: response.status, plan: response.ok ? await response.json() : null, date };
  }, freshPlayerId);
  expect(persisted.status).toBe(200);
  expect(persisted.plan.data_origin).toBe('synthetic');
  expect(persisted.plan.items).toHaveLength(2);
  expect(persisted.plan.items.map(item => item.position)).toEqual([0, 1]);

  await page.reload();
  await expect(page.locator('#teacher-daily-plan-title')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.teacher-lms__card p[role="status"]')).toContainText('저장된 오늘의 계획을 불러왔어요.');
  const reloaded = await page.evaluate(async ({ playerId, date }) => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1');
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${playerId}/plans/${date}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return response.ok ? await response.json() : null;
  }, { playerId: freshPlayerId, date: persisted.date });
  expect(reloaded.id).toBe(persisted.plan.id);
  expect(reloaded.version).toBe(persisted.plan.version);
  expect(reloaded.items.map(item => item.id)).toEqual(persisted.plan.items.map(item => item.id));
  await expect(order.getByRole('listitem').first()).toContainText('피키와 가위바위보');
});

test('persistent review: child touches Piki, confirms server plan, then sees the planned RPS activity', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');
  await page.locator('[data-review-profile="fresh"]')
    .getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
  await expect(page.getByRole('button', { name: '이 아동으로 놀이 시작' })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
  await page.waitForURL('**/play');
  const touchHand = page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' });
  await expect(touchHand).toBeVisible({ timeout: 20000 });
  await touchHand.click({ force: true });

  await expect(page.getByRole('heading', { name: '오늘은 이 놀이를 해볼까?' })).toBeVisible({ timeout: 15000 });
  const planList = page.getByRole('list', { name: '오늘의 놀이 순서' });
  await expect(planList.getByRole('listitem')).toHaveCount(2);
  await expect(planList.getByRole('listitem').nth(0)).toContainText('피키와 가위바위보');
  await expect(planList.getByRole('listitem').nth(1)).toContainText('수 세기 놀이');
  const planBounds = await page.locator('.child-plan-confirm__list').boundingBox();
  expect(planBounds.x).toBeGreaterThanOrEqual(0);
  expect(planBounds.x + planBounds.width).toBeLessThanOrEqual(720);
  await page.getByRole('button', { name: '오늘의 놀이 시작' }).click();
  await expect(page.locator('.activity-card[data-activity-id="RPS"]')).toBeVisible();
  await expect(page.locator('.activity-card')).toHaveCount(1);
  await page.locator('.activity-card[data-activity-id="RPS"]').click();
  await expect(page.locator('[data-mode="WIN"]')).toBeVisible();
  const sessionResponsePromise = page.waitForResponse(response =>
    response.request().method() === 'POST' && /\/api\/sessions$/.test(response.url()));
  await page.locator('[data-mode="WIN"]').click();
  const sessionResponse = await sessionResponsePromise;
  expect([200, 201]).toContain(sessionResponse.status());
  const session = await sessionResponse.json();
  const eventResponsePromise = page.waitForResponse(response =>
    response.request().method() === 'POST' && new RegExp(`/api/sessions/${session.id}/events$`).test(response.url()));
  await page.locator('.gesture-button').first().click();
  expect((await eventResponsePromise).status()).toBe(201);
  await expect(page.locator('.piki-feedback')).toBeVisible();
  const linkedPlan = await page.evaluate(async (playerId) => {
    const handoff = JSON.parse(sessionStorage.getItem('pikipick.institution-play.v1') ?? 'null');
    if (!handoff) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts();
    const date = `${parts.find(part => part.type === 'year')?.value}-${parts.find(part => part.type === 'month')?.value}-${parts.find(part => part.type === 'day')?.value}`;
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${playerId}/plans/${date}`, {
      headers: { 'X-Institution-Play-Token': handoff.token }, cache: 'no-store',
    });
    return response.ok ? { plan: await response.json(), itemId: handoff.planItemId } : null;
  }, freshPlayerId);
  expect(linkedPlan).not.toBeNull();
  expect(linkedPlan.plan.items.find(item => item.id === linkedPlan.itemId).status).toBe('in_progress');
});

test('persistent review: teacher dashboard reads the saved play after API server restart', async ({ page }) => {
  await page.goto('/teacher/login');
  await page.locator('input[type="email"]').fill('teacher.fixture@example.invalid');
  await page.locator('input[type="password"]').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');

  await page.goto(`/__review/teacher/${freshPlayerId}`);
  const dashboard = page.locator('[data-testid="isolated-institution-dashboard"]');
  await expect(dashboard).toBeVisible();
  await expect(dashboard.locator('.teacher-lms__summary')).toContainText('1');
  await expect(dashboard.getByRole('heading', { name: '최근 세션' })).toBeVisible();
  await expect(dashboard).toContainText('가위바위보');
});
