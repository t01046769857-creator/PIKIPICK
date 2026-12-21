const { test, expect } = require('@playwright/test');

function correctGesture(mode, opponent) {
  const beats = { ROCK: 'SCISSORS', SCISSORS: 'PAPER', PAPER: 'ROCK' };
  if (mode === 'WIN') return Object.keys(beats).find(gesture => beats[gesture] === opponent);
  if (mode === 'LOSE') return beats[opponent];
  return opponent;
}

async function touchPikiHand(page) {
  const hand = page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' });
  await expect(hand).toBeVisible({ timeout: 12000 });
  const box = await hand.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test('자유놀이 RPS의 손잡기·직접 연습·손 공개 잠금 흐름을 PC와 태블릿에서 확인한다', async ({ browser }, testInfo) => {
  test.setTimeout(90000);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 720, height: 900 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const playSessionRequests = [];
    const playSessionResponses = [];
    page.on('request', request => {
      if (/\/api\/sessions(?:\/|$)/.test(new URL(request.url()).pathname)) playSessionRequests.push(request.method());
    });
    page.on('response', response => {
      if (/\/api\/sessions(?:\/|$)/.test(new URL(response.url()).pathname)) playSessionResponses.push(response.status());
    });

    await page.goto('/play');
    await touchPikiHand(page);
    await expect(page.locator('.activity-card[data-activity-id="RPS"]')).toBeVisible();
    await page.locator('.activity-card[data-activity-id="RPS"]').click();
    await expect(page.getByRole('dialog', { name: /피키와 같이 해볼까/ })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: '시작할래요' }).click();

    const practice = page.getByRole('dialog', { name: '피키와 가위바위보 규칙 연습' });
    await expect(practice).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`rps-practice-${viewport.width}x${viewport.height}.png`) });
    for (let step = 0; step < 9; step += 1) {
      const prompt = await page.locator('.rule-practice > p').first().innerText();
      const handAlt = await page.locator('.rule-practice-opponent img[alt^="피키가 낸"]').getAttribute('alt');
      const opponent = ({ 바위: 'ROCK', 가위: 'SCISSORS', 보: 'PAPER' })[handAlt.replace('피키가 낸 ', '')];
      const mode = prompt.includes('이기는') ? 'WIN' : prompt.includes('지는') ? 'LOSE' : 'DRAW';
      const answer = ({ ROCK: '바위', SCISSORS: '가위', PAPER: '보' })[correctGesture(mode, opponent)];
      await page.getByRole('button', { name: answer, exact: true }).click();
      const next = page.locator('.rule-practice-navigation button').last();
      await expect(next).toBeEnabled();
      await next.click();
    }
    await expect(practice).toHaveCount(0);
    expect(playSessionRequests).toEqual([]);

    await page.locator('.mode-card[data-mode="WIN"]').click();
    const choices = page.locator('.gesture-button');
    await expect(choices.first()).toBeDisabled();
    await expect(choices.first()).toBeEnabled({ timeout: 2500 });
    const opponentAlt = await page.locator('.piki-opponent-move[data-phase="revealed"] img[alt^="피키가 낸"]').getAttribute('alt');
    await page.screenshot({ path: testInfo.outputPath(`rps-revealed-${viewport.width}x${viewport.height}.png`) });
    const opponent = ({ 바위: 'ROCK', 가위: 'SCISSORS', 보: 'PAPER' })[opponentAlt.replace('피키가 낸 ', '')];
    const answer = ({ ROCK: '바위', SCISSORS: '가위', PAPER: '보' })[correctGesture('WIN', opponent)];
    const eventSaved = kind => page.waitForResponse(r => r.request().method() === 'POST'
      && r.url().endsWith('/events') && r.request().postDataJSON()?.event_type === kind);
    const round = eventSaved('round_result');
    await page.getByRole('button', { name: answer, exact: true }).click();
    await expect(page.locator('.piki-feedback')).toBeVisible();
    const result = await round;
    expect((await result.json()).success).toBe(true);
    const ended = eventSaved('session_ended');
    await page.getByRole('button', { name: '이전 화면', exact: true }).click();
    await expect(page.locator('.mode-grid')).toBeVisible();
    const end = await ended;
    expect(end.url()).toBe(result.url());
    expect(end.status()).toBe(201);
    expect((await end.json()).event_type).toBe('session_ended');
    await expect.poll(() => playSessionRequests.filter(method => method === 'POST').length).toBeGreaterThan(0);
    expect(playSessionResponses.every(status => status >= 200 && status < 300)).toBeTruthy();
    await context.close();
  }
});

test('Muk-jji-ppa reveals the opponent hand before enabling input', async ({ browser }) => {
  test.setTimeout(60000);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 720, height: 900 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const writeRequests = [];
    page.on('request', request => {
      if (request.method() === 'POST' && /\/api\/(sessions|phase01\/.*events)(?:\/|$)/.test(new URL(request.url()).pathname)) {
        writeRequests.push(new URL(request.url()).pathname);
      }
    });

    await page.goto('/play');
    await touchPikiHand(page);
    const card = page.locator('.activity-card[data-activity-id="MUK_JJI_PPA"]');
    await expect(card).toBeVisible();
    await card.click();
    const guidance = page.locator('.daily-guidance__panel');
    if (await guidance.isVisible().catch(() => false)) {
      await guidance.locator('.daily-guidance__actions button').first().click();
    }

    const question = page.locator('.learning-question--muk');
    await expect(question).toBeVisible({ timeout: 12000 });
    const opponent = question.locator('.piki-opponent-move');
    await expect(opponent).toHaveAttribute('data-phase', 'preparing');
    await expect(question.locator('.learning-choice').first()).toBeDisabled();
    await expect(opponent).toHaveAttribute('data-phase', 'revealed', { timeout: 2500 });
    await expect(question.locator('.learning-choice').first()).toBeEnabled();
    await expect(opponent.locator('img[alt^="피키가 낸"]')).toBeVisible();
    expect(writeRequests).toEqual([]);
    await context.close();
  }
});
