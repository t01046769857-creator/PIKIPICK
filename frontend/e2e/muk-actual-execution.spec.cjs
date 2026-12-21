const { test, expect } = require('@playwright/test');

const gestureName = { ROCK: '바위', SCISSORS: '가위', PAPER: '보' };
const beats = { ROCK: 'SCISSORS', SCISSORS: 'PAPER', PAPER: 'ROCK' };

function winningGestureAgainst(opponent) {
  return Object.keys(beats).find(gesture => beats[gesture] === opponent);
}

async function touchPikiHand(page) {
  const hand = page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' });
  await expect(hand).toBeVisible({ timeout: 12000 });
  const box = await hand.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function readRevealedGesture(question) {
  const opponent = question.locator('.piki-opponent-move');
  await expect(opponent).toHaveAttribute('data-phase', 'revealed', { timeout: 2500 });
  const alt = await opponent.locator('img[alt^="피키가 낸"]').getAttribute('alt');
  const name = alt.replace('피키가 낸 ', '');
  return Object.keys(gestureName).find(gesture => gestureName[gesture] === name);
}

async function selectGesture(container, gesture) {
  await container.getByRole('button', { name: gestureName[gesture], exact: true }).click();
}

test('묵찌빠 실제 손 입력·오답 재시도·단계별 공격권·TiDB 이벤트 저장을 확인한다', async ({ browser }, testInfo) => {
  test.setTimeout(90000);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 720, height: 900 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    let sessionStartRequest;
    let sessionStartResponse;
    let sessionStartUrl;
    const eventReceipts = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (request.method() === 'POST' && path === '/api/sessions') {
        sessionStartRequest = request.postDataJSON();
      }
    });
    page.on('response', async response => {
      const path = new URL(response.url()).pathname;
      if (response.request().method() !== 'POST') return;
      if (path === '/api/sessions') {
        sessionStartResponse = await response.json().catch(() => undefined);
        sessionStartUrl = response.url();
      } else if (/^\/api\/sessions\/[0-9a-f-]+\/events$/i.test(path)) {
        const receipt = await response.json().catch(() => undefined);
        eventReceipts.push({ status: response.status(), receipt });
      }
    });

    await page.goto('/play');
    await touchPikiHand(page);
    const card = page.locator('.activity-card[data-activity-id="MUK_JJI_PPA"]');
    await expect(card).toBeEnabled({ timeout: 10000 });
    await card.click();
    const guidance = page.getByRole('dialog', { name: /피키와 같이 해볼까/ });
    await expect(guidance).toBeVisible();
    await page.getByRole('button', { name: '시작할래요' }).click();

    const tutorial = page.getByRole('dialog', { name: '피키와 묵찌빠 체험 연습' });
    await expect(tutorial).toBeVisible();
    await selectGesture(tutorial, 'ROCK');
    await expect(tutorial.getByText('빛나는 손을 다시 눌러 봐요')).toBeVisible();
    for (const [hand, phrase] of [['SCISSORS', '피키가 먼저'], ['PAPER', '내가 공격을'], ['SCISSORS', '내가 이겼어요']]) {
      await selectGesture(tutorial, hand);
      await expect(tutorial.getByRole('status')).toContainText(phrase);
      if (!phrase.includes('이겼어요')) await tutorial.getByRole('button', { name: '다음 손' }).click();
    }
    expect(sessionStartRequest).toBeUndefined();
    expect(eventReceipts).toEqual([]);
    await tutorial.getByRole('button', { name: '놀이 시작' }).click();

    const question = page.locator('.learning-question--muk');
    await expect(question).toBeVisible();
    const initialLayout = await page.evaluate(() => ({ width: window.innerWidth, documentWidth: document.documentElement.scrollWidth }));
    expect(initialLayout.documentWidth).toBeLessThanOrEqual(initialLayout.width + 1);
    const firstGesture = await readRevealedGesture(question);
    const firstCorrect = winningGestureAgainst(firstGesture);
    const firstWrong = Object.keys(gestureName).find(gesture => gesture !== firstCorrect);
    const firstSummary = await page.locator('.learning-progress-summary span').first().innerText();

    await selectGesture(page, firstWrong);
    await expect(page.locator('.learning-feedback.is-retry')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`muk-retry-${viewport.width}x${viewport.height}.png`) });
    await page.getByRole('button', { name: '다음 놀이' }).click();
    await expect(page.locator('.learning-progress-summary span').first()).toHaveText(firstSummary);
    await expect(question.locator('.piki-opponent-move')).toHaveAttribute('data-phase', 'preparing');
    const retryGesture = await readRevealedGesture(question);
    expect(retryGesture).toBe(firstGesture);
    await selectGesture(page, firstCorrect);
    await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();

    await page.locator('.learning-level-picker button[aria-label^="2단계"]').click();
    await expect(page.locator('.learning-progress-summary')).toContainText('2단계 · 1번째 놀이');
    await expect(question.locator('.learning-attack-note')).toContainText('공격권: 나');
    const levelTwoFirstOpponent = await readRevealedGesture(question);
    await selectGesture(page, winningGestureAgainst(levelTwoFirstOpponent));
    await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();
    await page.getByRole('button', { name: '다음 놀이' }).click();
    await expect(page.locator('.learning-progress-summary')).toContainText('2단계 · 2번째 놀이');
    await expect(question.locator('.learning-attack-note')).toContainText('공격권: 피키');
    const levelTwoSecondOpponent = await readRevealedGesture(question);
    await selectGesture(page, winningGestureAgainst(levelTwoSecondOpponent));
    await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();

    await page.locator('.learning-level-picker button[aria-label^="3단계"]').click();
    await expect(question.locator('.learning-attack-note')).toContainText('공격권: 나');
    const levelThreeOpponent = await readRevealedGesture(question);
    await selectGesture(page, levelThreeOpponent);
    await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();

    await page.locator('.learning-level-picker button[aria-label^="4단계"]').click();
    await expect(question.locator('.learning-attack-note')).toContainText('공격권: 나');
    const levelFourOpponent = await readRevealedGesture(question);
    await selectGesture(page, levelFourOpponent);
    await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`muk-same-hand-${viewport.width}x${viewport.height}.png`) });

    await page.getByRole('button', { name: '놀이 고르기로' }).click();
    await expect.poll(() => Boolean(sessionStartRequest && sessionStartResponse?.id && sessionStartUrl)).toBeTruthy();
    await expect.poll(() => eventReceipts.length).toBeGreaterThanOrEqual(6);
    await expect.poll(() => eventReceipts.some(item => item.receipt?.event_type === 'session_ended'), { timeout: 15000 }).toBeTruthy();
    expect(eventReceipts.every(item => item.status === 201 && item.receipt?.client_event_id)).toBeTruthy();

    const apiOrigin = new URL(sessionStartUrl).origin;
    const verify = await context.request.get(`${apiOrigin}/api/sessions/${sessionStartResponse.id}`, {
      headers: { Authorization: `Bearer ${sessionStartRequest.session_token}` },
    });
    expect(verify.status()).toBe(200);
    const persisted = await verify.json();
    expect(persisted.session.id).toBe(sessionStartResponse.id);
    expect(persisted.session.details.data_origin).toBe('synthetic');
    expect(persisted.session.status).toBe('completed');
    const rounds = persisted.events.filter(event => event.event_type === 'round_result');
    expect(rounds.length).toBeGreaterThanOrEqual(6);
    expect(rounds[0].details.problem_id).toBe(rounds[1].details.problem_id);
    expect(rounds[0].details.attempt_index).toBe(1);
    expect(rounds[1].details.attempt_index).toBe(2);
    expect(rounds[0].success).toBe(false);
    expect(rounds[1].success).toBe(true);
    expect(rounds.some(event => event.details.rule_id === 'muk-match' && event.success === true)).toBeTruthy();
    expect(rounds.some(event => event.details.rule_id === 'muk-duel' && event.success === true)).toBeTruthy();
    expect(persisted.events.some(event => event.event_type === 'session_ended')).toBeTruthy();

    await context.close();
  }
});

test('수 세기·숫자·패턴은 직접 체험 안내 뒤 정식 입력만 서버에 기록한다', async ({ browser }, testInfo) => {
  // Six independent browser contexts, each with a missed attempt and retry.
  test.setTimeout(240000);
  const games = [
    { id: 'FINGER_COUNT', title: '수 세기 놀이', guidanceTitle: '수 세기' },
    { id: 'NUMBER', title: '숫자 놀이', guidanceTitle: '숫자 놀이' },
    { id: 'PATTERN', title: '패턴·순서 놀이', guidanceTitle: '패턴 놀이' },
  ];
  for (const viewport of [{ width: 1440, height: 900 }, { width: 720, height: 900 }]) {
    for (const game of games) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      const sessionPosts = [];
      const eventReceipts = [];
      let sessionResponseUrl;
      let sessionResponseBody;
      page.on('request', request => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/sessions') {
          sessionPosts.push(request.postDataJSON());
        }
      });
      page.on('response', async response => {
        if (response.request().method() !== 'POST') return;
        const path = new URL(response.url()).pathname;
        if (path === '/api/sessions') {
          sessionResponseUrl = response.url();
          sessionResponseBody = await response.json().catch(() => undefined);
        } else if (/^\/api\/sessions\/[0-9a-f-]+\/events$/i.test(path)) {
          eventReceipts.push({ status: response.status(), receipt: await response.json().catch(() => undefined) });
        }
      });

      await page.goto('/play');
      await touchPikiHand(page);
      const card = page.locator(`.activity-card[data-activity-id="${game.id}"]`);
      await expect(card).toBeEnabled({ timeout: 10000 });
      await card.click();
      await expect(page.getByRole('dialog', { name: /피키와 같이 해볼까/ })).toBeVisible();
      await page.getByRole('button', { name: '시작할래요' }).click();
      const tutorial = page.getByRole('dialog', { name: `피키와 ${game.guidanceTitle} 체험 연습` });
      await expect(tutorial).toBeVisible();

      let correctButton;
      if (game.id === 'FINGER_COUNT') {
        const target = Number((await tutorial.locator('.counting-items').getAttribute('aria-label')).match(/\d+/)[0]);
        correctButton = tutorial.getByRole('button', { name: String(target), exact: true });
      } else if (game.id === 'NUMBER') {
        const values = await tutorial.locator('.number-equation strong').allTextContents();
        const missing = (Number(values[0]) + Number(values[1])) / 2;
        correctButton = tutorial.getByRole('button', { name: String(missing), exact: true });
      } else {
        correctButton = tutorial.getByRole('button', { name: '동그라미', exact: true });
      }
      await correctButton.click();
      await expect(tutorial.getByRole('status')).toHaveText('잘 해봤어요!');
      expect(sessionPosts).toEqual([]);
      expect(eventReceipts).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`${game.id.toLowerCase()}-tutorial-${viewport.width}x${viewport.height}.png`) });
      await tutorial.getByRole('button', { name: '놀이 시작' }).click();

      const formalQuestion = game.id === 'FINGER_COUNT' ? page.locator('.learning-question--counting')
        : game.id === 'NUMBER' ? page.locator('.learning-question--number') : page.locator('.learning-question--pattern');
      await expect(formalQuestion).toBeVisible();
      const layout = await page.evaluate(() => ({ width: window.innerWidth, documentWidth: document.documentElement.scrollWidth }));
      expect(layout.documentWidth).toBeLessThanOrEqual(layout.width + 1);

      let formalAnswer;
      if (game.id === 'FINGER_COUNT') {
        const target = Number((await formalQuestion.locator('.counting-items').getAttribute('aria-label')).match(/\d+/)[0]);
        formalAnswer = formalQuestion.getByRole('button', { name: String(target), exact: true });
      } else if (game.id === 'NUMBER') {
        const values = await formalQuestion.locator('.number-equation strong').allTextContents();
        const missing = (Number(values[0]) + Number(values[1])) / 2;
        formalAnswer = formalQuestion.getByRole('button', { name: String(missing), exact: true });
      } else {
        formalAnswer = formalQuestion.getByRole('button', { name: '동그라미', exact: true });
      }
      const sessionResponseWait = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/api/sessions', { timeout: 15000 });
      const eventResponseWait = page.waitForResponse(response => response.request().method() === 'POST'
        && /^\/api\/sessions\/[0-9a-f-]+\/events$/i.test(new URL(response.url()).pathname), { timeout: 15000 });
      await page.getByRole('button', { name:'도움 보기', exact:true }).click();
      await expect(page.locator('.learning-hint').first()).toBeVisible();
      await page.getByRole('button', { name:'힌트 닫기', exact:true }).click();
      const options = formalQuestion.locator('.learning-choice');
      await expect(options.and(formalAnswer)).toHaveCount(1);
      const firstIsAnswer = await options.first().and(formalAnswer).count();
      await options.nth(firstIsAnswer ? 1 : 0).click();
      const sessionResponse = await sessionResponseWait;
      const eventResponse = await eventResponseWait;
      expect(sessionResponse.status()).toBe(201);
      expect(eventResponse.status()).toBe(201);
      await expect(page.locator('.learning-feedback.is-retry')).toBeVisible();
      await page.locator('.learning-feedback.is-retry .primary').click();
      await formalAnswer.click();
      await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();
      await page.getByRole('button', { name: '놀이 고르기로' }).click();
      await expect.poll(() => eventReceipts.some(item => item.receipt?.event_type === 'session_ended'), { timeout: 15000 }).toBeTruthy();
      expect(sessionPosts).toHaveLength(1);
      expect(sessionResponseBody?.id).toBeTruthy();
      expect(sessionResponseUrl).toBeTruthy();

      const verify = await context.request.get(`${new URL(sessionResponseUrl).origin}/api/sessions/${sessionResponseBody.id}`, {
        headers: { Authorization: `Bearer ${sessionPosts[0].session_token}` },
      });
      expect(verify.status()).toBe(200);
      const persisted = await verify.json();
      expect(persisted.session.details.data_origin).toBe('synthetic');
      const attempts = persisted.events.filter(event => event.event_type === 'round_result');
      expect(attempts.map(event => event.success)).toEqual([false, true]);
      expect(attempts.map(event => event.details.attempt_index)).toEqual([1,2]);
      expect(attempts[0].details.used_hint).toBe(true);
      expect(attempts[0].details.problem_id).toBe(attempts[1].details.problem_id);
      expect(persisted.events.filter(event => event.event_type === 'round_result' && event.success === true)).toHaveLength(1);
      expect(persisted.events.some(event => event.event_type === 'session_ended')).toBeTruthy();
      await context.close();
    }
  }
});
