const { test, expect } = require('@playwright/test');

const handoffPlayer = '20000000-0000-4000-8000-000000000003';

test('교사 계획에서 첫 놀이를 완료하고 다음 기관 권한으로 두 번째 놀이를 시작한다', async ({ page }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const sessions = [];
  page.on('response', async response => {
    if (response.url().endsWith('/api/sessions') && response.request().method() === 'POST'
        && response.status() === 201) {
      const body = await response.json();
      sessions.push({ id: body.id, activityVersionId: body.activity_version_id });
    }
  });

  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');
  const childCard = page.locator(`[data-review-profile="handoff"]`);
  await expect(childCard).toContainText('연속 놀이 인계 검수 아동');
  await childCard.getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();

  await expect(page.getByRole('region', { name: '오늘의 놀이 계획' })).toBeVisible({ timeout: 15000 });
  const planState = await page.evaluate(async id => {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${id}/plans/${date}`, {
      headers: { Authorization: `Bearer ${sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? ''}` },
    });
    return { status: response.status, plan: response.ok ? await response.json() : null };
  }, handoffPlayer);
  if (planState.status === 404) {
    await page.getByLabel('놀이 분량 설정').selectOption('manual');
    const required = page.getByRole('group', { name: '오늘 진행할 필수 놀이' });
    const activityLabels = required.locator('label');
    const labelCount = await activityLabels.count();
    let selectedCounting = false;
    let selectedNumber = false;
    for (let index = 0; index < labelCount; index += 1) {
      const label = activityLabels.nth(index);
      const text = await label.innerText();
      const checkbox = label.locator('input[type="checkbox"]');
      const shouldSelect = text.includes('수 세기 놀이') || text.includes('숫자 놀이');
      if (text.includes('수 세기 놀이')) selectedCounting = true;
      if (text.includes('숫자 놀이')) selectedNumber = true;
      if (shouldSelect) await checkbox.check();
      else if (await checkbox.isChecked()) await checkbox.uncheck();
    }
    expect(selectedCounting).toBeTruthy();
    expect(selectedNumber).toBeTruthy();
    await page.getByLabel('수 세기 놀이 라운드 분량').fill('1');
    await page.getByLabel('숫자 놀이 라운드 분량').fill('1');
    await page.getByRole('button', { name: '오늘의 계획 저장' }).click();
    await expect(page.locator('[data-testid="isolated-institution-dashboard"] p[role="status"]'))
      .toContainText('계획을 저장했어요');
  } else {
    // A previous partial run may have created this plan; reuse it only when still wholly pending.
    expect(planState.status).toBe(200);
    expect(planState.plan.items).toHaveLength(2);
    expect(planState.plan.items.every(item => item.status === 'pending'
      && item.configuration.adjustment_mode === 'manual' && item.configuration.round_limit === 1)).toBeTruthy();
  }

  await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
  await page.waitForURL('**/play');
  const touchHand = page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' });
  await expect(touchHand).toBeVisible({ timeout: 12000 });
  const touchBox = await touchHand.boundingBox();
  expect(touchBox).not.toBeNull();
  await page.mouse.click(touchBox.x + touchBox.width / 2, touchBox.y + touchBox.height / 2);
  const assignedGame = page.locator('.activity-card[data-activity-id="FINGER_COUNT"]');
  await expect(assignedGame).toHaveAttribute('aria-label', /놀이 시작/);
  await expect(page.getByRole('button', { name: '오늘의 놀이 시작' })).toHaveCount(0);
  const guidanceDialog = page.getByRole('dialog');
  if (await guidanceDialog.count()) await page.getByRole('button', { name: '시작할래요' }).click();
  await assignedGame.click();
  await expect(page.getByRole('heading', { name: '수 세기 놀이' })).toBeVisible();

  const countItems = page.locator('.counting-items');
  await expect(countItems).toBeVisible();
  const countLabel = await countItems.getAttribute('aria-label');
  const target = Number(countLabel.match(/\d+/)?.[0]);
  expect(Number.isInteger(target)).toBeTruthy();
  await page.locator('.learning-choice--number').filter({ hasText: new RegExp(`^${target}$`) }).click();
  await expect(page.getByRole('button', { name: '다음 놀이' })).toBeVisible();
  await page.getByRole('button', { name: '다음 놀이' }).click();

  await expect(page.getByRole('heading', { name: '숫자 놀이' })).toBeVisible({ timeout: 20000 });
  await expect.poll(() => sessions.length).toBe(2);
  const activeHandoff = await page.evaluate(() => JSON.parse(
    sessionStorage.getItem('pikipick.institution-play.v1') ?? 'null'));
  expect(activeHandoff.planItemId).toBeTruthy();
  expect(activeHandoff.pendingHandoff).toBeUndefined();

  const secondAnswer = page.locator('.learning-choice--number').first();
  await expect(secondAnswer).toBeVisible();
  const eventResponse = page.waitForResponse(response =>
    /\/api\/sessions\/[^/]+\/events$/.test(new URL(response.url()).pathname)
      && response.request().method() === 'POST');
  await secondAnswer.click();
  const event = await eventResponse;
  expect([200, 201]).toContain(event.status());
  expect(sessions[0].id).not.toBe(sessions[1].id);
  console.log(`synthetic plan=${activeHandoff.planId}; first_session=${sessions[0].id}; second_session=${sessions[1].id}`);
});
