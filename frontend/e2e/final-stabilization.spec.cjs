const { test, expect } = require('@playwright/test');

const playerId = '20000000-0000-4000-8000-000000000008';

async function submitAnswer(page, answer) {
  const responsePromise = page.waitForResponse(response =>
    /\/api\/sessions\/[^/]+\/events$/.test(new URL(response.url()).pathname)
      && response.request().method() === 'POST');
  await page.getByRole('button', { name: String(answer), exact: true }).click();
  const response = await responsePromise;
  expect([200, 201]).toContain(response.status());
  await expect(page.locator('.learning-feedback')).toBeVisible();
}

async function retrySameRound(page) {
  await page.getByRole('button', { name: '다음 놀이' }).click();
  await expect(page.locator('.learning-feedback')).toHaveCount(0);
}

test('합성 아동의 도움 단계·두 놀이 완료·교사 기록을 실제 실행 경로로 검증한다', async ({ page }) => {
  test.setTimeout(240000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');

  const childCard = page.locator('[data-review-profile="stabilization-interaction"]');
  await expect(childCard).toContainText('도움 피드백 상호작용 검수 아동');
  await childCard.getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
  await expect(page.getByRole('region', { name: '오늘의 놀이 계획' })).toBeVisible({ timeout: 15000 });

  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const planBefore = await page.evaluate(async ({ id, localDate }) => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? '';
    const response = await fetch(`/__isolated_api/api/v1/daily/children/${id}/plans/${localDate}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { status: response.status, plan: response.ok ? await response.json() : null };
  }, { id: playerId, localDate: date });
  const alreadyCompleted = planBefore.status === 200
    && planBefore.plan.items.length === 2
    && planBefore.plan.items.every(item => item.status === 'completed');

  if (planBefore.status === 404) {
    await page.getByLabel('놀이 분량 설정').selectOption('manual');
    const required = page.getByRole('group', { name: '오늘 진행할 필수 놀이' });
    const labels = required.locator('label');
    let foundCount = false;
    let foundNumber = false;
    for (let index = 0; index < await labels.count(); index += 1) {
      const label = labels.nth(index);
      const title = await label.innerText();
      const checkbox = label.locator('input[type="checkbox"]');
      const selected = title.includes('수 세기 놀이') || title.includes('숫자 놀이');
      if (title.includes('수 세기 놀이')) foundCount = true;
      if (title.includes('숫자 놀이')) foundNumber = true;
      if (selected) await checkbox.check();
      else if (await checkbox.isChecked()) await checkbox.uncheck();
    }
    expect(foundCount && foundNumber).toBeTruthy();
    await page.getByLabel('수 세기 놀이 라운드 분량').fill('1');
    await page.getByLabel('숫자 놀이 라운드 분량').fill('1');
    await page.getByRole('button', { name: '오늘의 계획 저장' }).click();
    await expect(page.locator('[data-testid="isolated-institution-dashboard"] p[role="status"]'))
      .toContainText('계획을 저장했어요');
  } else {
    expect(planBefore.status).toBe(200);
    expect(planBefore.plan.items).toHaveLength(2);
    expect(alreadyCompleted || planBefore.plan.items.every(item => item.status === 'pending'
      && item.configuration.adjustment_mode === 'manual'
      && item.configuration.round_limit === 1)).toBeTruthy();
  }

  if (!alreadyCompleted) {
  await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
  await page.waitForURL('**/play');
  await page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' }).click({ force: true });
  await page.getByRole('button', { name: '오늘의 놀이 시작' }).click();
  const countingCard = page.locator('.activity-card[data-activity-id="FINGER_COUNT"]');
  await expect(countingCard).toHaveAttribute('aria-label', /놀이 시작/);
  await countingCard.click();
  await expect(page.getByRole('heading', { name: '수 세기 놀이' })).toBeVisible();
  await expect(page.locator('.counting-items')).toBeVisible();

  const target = Number((await page.locator('.counting-items').getAttribute('aria-label')).match(/\d+/)?.[0]);
  expect(Number.isInteger(target)).toBeTruthy();
  const choices = page.locator('.learning-choice--number');
  const wrongChoice = Number(await choices.evaluateAll((nodes, value) =>
    nodes.map(node => Number(node.textContent)).find(option => option !== value), target));
  expect(Number.isInteger(wrongChoice)).toBeTruthy();

  for (let index = 0; index < 2; index += 1) {
    await submitAnswer(page, wrongChoice);
    if (index === 0) {
      await expect(page.locator('.learning-feedback')).not.toContainText(`${target}개의 사물을 찾았어요`);
      await expect(page.locator('.learning-feedback')).not.toContainText('정답은');
    }
    await retrySameRound(page);
  }
  const hintButton = page.getByRole('button', { name: '도움 보기' });
  await expect(hintButton).toHaveClass(/is-help-suggested/);
  await hintButton.click();
  await expect(page.getByText(/반짝이는 사물을 톡톡 눌러 세어 봐요/)).toBeVisible();

  for (let index = 0; index < 2; index += 1) {
    await submitAnswer(page, wrongChoice);
    await retrySameRound(page);
  }
  const answerGuideButton = page.getByRole('button', { name: '정답과 방법 보기' });
  await expect(answerGuideButton).toBeVisible();
  await answerGuideButton.click();
  await expect(page.getByText(`사물을 하나씩 세면 ${target}개예요.`)).toBeVisible();
  await submitAnswer(page, target);
  await expect(page.getByRole('button', { name: '다음 놀이' })).toBeVisible();
  await page.getByRole('button', { name: '다음 놀이' }).click();

  await expect(page.getByRole('heading', { name: '숫자 놀이' })).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.learning-question--number')).toBeVisible();
  // This plan has one round per activity. Retry the visible choices until the
  // existing game judge reports its correct result; no answer is injected.
  let secondCompleted = false;
  for (let attempt = 0; attempt < 12 && !secondCompleted; attempt += 1) {
    const options = await page.locator('.learning-choice--number').allTextContents();
    for (const option of options) {
      await submitAnswer(page, Number(option));
      const correct = await page.locator('.learning-feedback').evaluate(element =>
        element.classList.contains('is-correct'));
      if (correct) {
        secondCompleted = true;
        break;
      }
      await retrySameRound(page);
    }
  }
  expect(secondCompleted).toBeTruthy();
  await page.getByRole('button', { name: '다음 놀이' }).click();
  await expect(page.getByRole('heading', { name: '오늘의 놀이를 모두 마쳤어요!' })).toBeVisible();
  }

  const finalState = await page.evaluate(async ({ id, localDate }) => {
    const teacherToken = sessionStorage.getItem('pikipick.teacher.access-token.v1') ?? '';
    const planResponse = await fetch(`/__isolated_api/api/v1/daily/children/${id}/plans/${localDate}`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    const dashboardResponse = await fetch(`/__isolated_api/api/teacher/children/${id}/dashboard?days=30`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    return {
      planStatus: planResponse.status,
      plan: planResponse.ok ? await planResponse.json() : null,
      dashboardStatus: dashboardResponse.status,
      dashboard: dashboardResponse.ok ? await dashboardResponse.json() : null,
    };
  }, { id: playerId, localDate: date });
  expect(finalState.planStatus).toBe(200);
  expect(finalState.plan.items.map(item => item.status)).toEqual(['completed', 'completed']);
  expect(finalState.dashboardStatus).toBe(200);
  expect(finalState.dashboard.summary.attempts).toBeGreaterThanOrEqual(6);
  const help = finalState.plan.items[0].configuration.first_problem.help_state;
  expect(help.actual_hint_shown).toBeTruthy();
  expect(help.answer_revealed).toBeTruthy();
  console.log(`synthetic child=${playerId}; first-round-help=${JSON.stringify(help)}; teacher-attempts=${finalState.dashboard.summary.attempts}`);
});
