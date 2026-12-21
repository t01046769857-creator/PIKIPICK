const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

const sizes = [{ width: 1440, height: 900 }, { width: 720, height: 900 }];
const local = 'http://127.0.0.1:5186';
const api = 'http://127.0.0.1:8016';
const beats = { ROCK: 'SCISSORS', PAPER: 'ROCK', SCISSORS: 'PAPER' };
const name = { ROCK: '바위', PAPER: '보', SCISSORS: '가위' };
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.beforeEach(({ page }) => page.setDefaultTimeout(18000));
test.skip(process.env.PIKIPICK_E2E_BASE_URL !== local, 'Only run against the local synthetic development service.');

async function touchHand(page) {
  const hand = page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' });
  await expect(hand).toBeVisible({ timeout: 15000 });
  const box = await hand.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function fits(page, control) {
  await expect(control).toBeVisible();
  await expect(control).toBeInViewport({ ratio: 0.98 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
}
async function capture(page, info, tag) {
  await page.screenshot({ path: info.outputPath(tag + '-' + page.viewportSize().width + '.png') });
}
async function persisted(sessionResponse, initialSession) {
  expect(sessionResponse.status()).toBe(201);
  const session = initialSession ?? await sessionResponse.json();
  expect(session.details.data_origin).toBe('synthetic');
  const token = sessionResponse.request().postDataJSON().session_token;
  const verify = await sessionResponse.frame().page().request.get(api + '/api/sessions/' + session.id,
    { headers: { Authorization: 'Bearer ' + token } });
  expect(verify.status()).toBe(200);
  const saved = await verify.json();
  expect(saved.session.id).toBe(session.id);
  expect(saved.session.status).toBe('completed');
  expect(saved.events.filter(e => e.event_type === 'session_ended')).toHaveLength(1);
  return saved;
}
const start = page => page.waitForResponse(r => r.request().method() === 'POST' && r.url() === api + '/api/sessions');
const savedEvent = (page, kind) => page.waitForResponse(r => r.request().method() === 'POST' &&
  r.url().endsWith('/events') && r.request().postDataJSON()?.event_type === kind);

for (const viewport of sizes) test('실전 묵찌빠 무득점 턴과 승패 저장 ' + viewport.width, async ({ browser }, info) => {
  test.setTimeout(210000);
  const page = await browser.newPage({ viewport, hasTouch: viewport.width === 720 });
  await page.goto('/play');
  await touchHand(page);
  await page.locator('[data-activity-id="MUK_JJI_PPA"]').click();
  await page.getByRole('dialog').getByText('나중에').click();
  await page.getByText('피키와 한 판!').click();
  const board = page.locator('.muk-match');
  const history = [];
  // Play the real random opponent. No hand, server receipt or score is injected.
  for (let game = 0; game < 2; game++) {
    const session = start(page);
    const turns = [];
    let attacker = null;
    let winner = null;
    for (let i = 1; i <= 50; i++) {
      await expect(board).toHaveAttribute('data-turn', String(i));
      if (attacker) await expect(board.locator('.is-attacking')).toContainText(attacker === 'CHILD' ? '나' : '피키');
      if (i === 1) await board.getByText('도움 보기').click();
      const hand = Object.keys(name)[i % 3];
      const button = board.getByRole('button', { name: name[hand], exact: true });
      await fits(page, button);
      const response = savedEvent(page, 'muk_turn');
      if (viewport.width === 720) await button.tap();
      else await button.dblclick();
      const move = board.locator('.piki-opponent-move[data-phase="revealed"] img');
      await expect(move).toBeVisible();
      const alt = await move.getAttribute('alt');
      const other = Object.keys(name).find(k => alt.endsWith(name[k]));
      expect(other).toBeTruthy();
      winner = hand === other ? attacker : null;
      const next = hand === other ? null : beats[hand] === other ? 'CHILD' : 'PIKI';
      const receipt = await response;
      expect(receipt.status()).toBe(201);
      const event = await receipt.json();
      expect(event.details).toEqual({ player: hand, opponent: other, attacker, next_attacker: next, winner, used_hint: i === 1 });
      expect(event.success).toBeNull();
      expect(event.round_index).toBeNull();
      turns.push(event.id);
      if (winner) break;
      attacker = next;
      await board.getByText('다음 손').click({ timeout: 15000 });
    }
    expect(winner).toBeTruthy();
    await expect(board.getByRole('status')).toContainText(winner === 'CHILD' ? '내가 이겼어요' : '피키가 이겼어요');
    await expect(board.getByText('한 판 더')).toBeVisible({ timeout: 15000 });
    const saved = await persisted(await session);
    const events = saved.events.filter(e => e.event_type === 'muk_turn');
    expect(events.map(e => e.id)).toEqual(turns);
    expect(events.at(-1).details.winner).toBe(winner);
    expect(saved.events.some(e => e.event_type === 'round_result')).toBeFalsy();
    history.push({ session: saved.session.id, turns: events.map(e => ({ id: e.id, ...e.details })) });
    fs.writeFileSync(info.outputPath('matches.json'), JSON.stringify(history, null, 2));
    await capture(page, info, 'match-' + game);
    if (game === 0) await board.getByText('한 판 더').click();
  }
  await board.getByText('규칙 연습으로').click();
  await expect(page.locator('.learning-level-picker')).toBeVisible();
  await page.close();
});

async function teacherLogin(page) {
  const creds = fs.readFileSync('../.tmp/ti-db-review/review-teacher.credentials.local.txt', 'utf8');
  await page.goto('/teacher/login');
  if (new URL(page.url()).origin !== local) throw new Error('Unexpected login host');
  await page.getByLabel('이메일').fill(creds.match(/[\w.+-]+@[\w.-]+/)[0]);
  await page.getByLabel('비밀번호').fill(creds.match(/^Password: (.+)$/m)[1].trim());
  const childRequest = page.waitForResponse(r => r.url() === api + '/api/teacher/children');
  const dashboardRequest = page.waitForResponse(r => r.url().startsWith(api + '/api/teacher/children/') && r.url().includes('/dashboard?'));
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await page.waitForURL('**/teacher/dashboard');
  const { children } = await (await childRequest).json();
  if (children.length !== 1 || !creds.includes(children[0].id)) throw new Error('Synthetic assignment mismatch');
  await page.locator('.teacher-lms__children button').click();
  const response = await dashboardRequest;
  expect(response.status()).toBe(200);
  return response.json();
}

async function trial(page, game) {
  const dialog = page.locator('.daily-guidance__panel');
  // Completed tutorials stay optional and can be requested again.
  const feature = { '묵찌빠':'muk-jji-ppa', '수 세기':'finger-count', '패턴':'pattern-order', '숫자':'number-play',
    '가위바위보':'rock-paper-scissors', '상상':'imagination-expression' }[game];
  await expect(page.locator('.daily-guidance__help')).toHaveAttribute('data-feature',feature,{ timeout:18000 });
  if (!await dialog.isVisible()) await page.getByRole('button', { name: '피키에게 다시 도움 요청' }).click();
  await dialog.getByText('시작할래요').click();
  const practice = page.locator('.daily-guidance__practice');
  if (game === '상상') return paintSample(page);
  if (game === '가위바위보') {
    for (let step = 0; step < 9; step++) {
      const prompt = await practice.locator('.rule-practice > p').first().innerText();
      const alt = await practice.locator('.rule-practice-opponent img[alt^="피키가 낸"]').getAttribute('alt');
      const other = Object.keys(name).find(h => alt.endsWith(name[h]));
      const hand = prompt.includes('이기는') ? Object.keys(beats).find(h => beats[h] === other)
        : prompt.includes('지는') ? beats[other] : other;
      await practice.getByRole('button', { name:name[hand], exact:true }).click();
      await practice.locator('.rule-practice-navigation button').last().click();
    }
    await expect(practice).toHaveCount(0);
    return;
  }
  if (game === '묵찌빠') {
    for (const hand of ['가위', '보', '가위']) {
      await practice.getByRole('button', { name: hand, exact: true }).click();
      const next = practice.getByText('다음 손');
      await expect(next.or(practice.getByText('놀이 시작'))).toBeVisible();
      if (await next.isVisible()) await next.click();
    }
  } else if (game === '수 세기') {
    const n = (await practice.locator('.counting-items').getAttribute('aria-label')).match(/\d+/)[0];
    await practice.getByRole('button', { name: n, exact: true }).click();
  } else if (game === '숫자') {
    const [left, right] = await practice.locator('.number-equation strong').allTextContents();
    await practice.getByRole('button', { name: String((+left + +right) / 2), exact: true }).click();
  } else await practice.getByRole('button', { name: '동그라미', exact:true }).click();
  await practice.getByText('놀이 시작').click();
  await expect(practice).toHaveCount(0, { timeout: 12000 });
}

for (const answer of [false, true]) test('개발 자유 RPS ' + (answer ? '세 규칙의 종료와 서버 보상 복원' : '세 규칙 입력 전 이탈'), async ({ page }, info) => {
  test.setTimeout(180000);
  const sessions = [];
  const slugs = [];
  const unlocks = [];
  const visits = [];
  page.on('response', r => {
    if (r.request().method() === 'POST' && r.url().endsWith('/discover')) visits.push(r);
  });
  await page.addInitScript(() => {
    window.tour = [];
    window.flights = [];
    const awards = () => {
      const player = JSON.parse(localStorage.getItem('pikipick.learning.api.last-session.v1') || 'null')?.playerId;
      return JSON.parse(localStorage.getItem('pikipick.reward-animation.v1.' + player) || '[]');
    };
    window.onLoadAwards = awards();
    window.addEventListener('pagehide', () => {
      sessionStorage.setItem('flight-exit', JSON.stringify({ awards:awards(), frames:window.flights }));
    });
    function track() {
      const badge = document.querySelector('.treasure-attraction .chest-attraction-lab__badge-popup');
      if (badge?.style.position === 'fixed') {
        const src = badge.querySelector('img').getAttribute('src');
        const slot = [...document.querySelectorAll('.lxp-secret__book-earned-badge')].find(i => i.getAttribute('src') === src);
        const f = window.flights.at(-1);
        if (f?.src !== src) window.flights.push({ src, frames:0, gap:10000 });
        if (slot) {
          const a = badge.getBoundingClientRect();
          const b = slot.getBoundingClientRect();
          const item = window.flights.at(-1);
          item.frames++;
          item.gap = Math.min(item.gap, Math.hypot(a.x + a.width/2 - b.x - b.width/2, a.y + a.height/2 - b.y - b.height/2));
        }
      }
      requestAnimationFrame(track);
    }
    requestAnimationFrame(track);
    for (const type of ['secret-land-theme-unlocked', 'secret-land-auto-walk-arrived']) {
      window.addEventListener('pikipick:' + type, e => window.tour.push([type, e.detail.themeId]));
    }
  });
  await page.goto('/play');
  await touchHand(page);
  await page.locator('[data-activity-id="RPS"]').click();
  await trial(page, '가위바위보');
  const record = () => fs.writeFileSync(info.outputPath('rps.json'), JSON.stringify({ sessions, slugs, unlocks }, null, 2));
  for (const mode of ['WIN', 'LOSE', 'DRAW']) {
    const started = page.waitForResponse(r => r.url() === api + '/api/sessions' && r.request().method() === 'POST');
    await page.locator('.mode-card[data-mode="' + mode + '"]').click();
    const response = await started;
    const session = await response.json();
    expect(session.details.data_origin).toBe('synthetic');
    expect(session.mode).toBe(mode);
    const row = { id:session.id, mode, answer };
    sessions.push(row);
    record();
    await expect(page.locator('.game-current-rule')).toHaveText({WIN:'이기기',LOSE:'지기',DRAW:'비기기'}[mode]);
    const opponent = page.locator('.piki-opponent-move[data-phase=revealed] img[alt^="피키가 낸"]');
    const alt = await opponent.getAttribute('alt');
    if (answer) {
      const other = Object.keys(name).find(h => alt.endsWith(name[h]));
      const hand = mode === 'WIN' ? Object.keys(beats).find(h => beats[h] === other) : mode === 'LOSE' ? beats[other] : other;
      const result = savedEvent(page, 'round_result');
      await page.getByRole('button', { name:name[hand], exact:true }).click();
      await expect(page.locator('.piki-feedback.success')).toBeVisible();
      const event = await (await result).json();
      expect(event.success).toBe(true);
      row.result = event.id;
      slugs.push(...event.reward_delta.awarded_badges);
      unlocks.push(...event.reward_delta.unlocked_themes);
      record();
      await capture(page, info, mode);
    }
    const end = savedEvent(page, 'session_ended');
    await page.getByRole('button', { name:'이전 화면', exact:true }).click();
    await expect(page.locator('.mode-grid')).toBeVisible();
    const endResponse = await end;
    expect(endResponse.status()).toBe(201);
    const ended = await endResponse.json();
    row.end = ended.id;
    slugs.push(...ended.reward_delta.awarded_badges);
    unlocks.push(...ended.reward_delta.unlocked_themes);
    const saved = await persisted(response);
    expect(saved.events.filter(e => e.event_type === 'round_result').map(e => e.id)).toEqual(answer ? [row.result] : []);
    record();
  }
  if (!answer) return;
  expect(new Set(slugs).size).toBe(slugs.length);
  expect(slugs.length).toBeGreaterThanOrEqual(4);
  expect(unlocks).toEqual(['sprout-hill']);
  await expect(page.locator('.story-secret-entry b')).toBeVisible();
  await page.locator('.story-secret-entry').click();
  await expect(page).toHaveURL(local + '/play/world');
  const guide = async (id, count) => {
    const panel = page.locator('[aria-labelledby="' + id + '"]');
    for (let n = 1; n <= count; n++) {
      await expect(panel.locator('.first-reward-tutorial__progress')).toHaveText(n + ' / ' + count);
      await panel.getByRole('button',{name:n === count ? '탐험하기' : '다음',exact:true}).click();
    }
  };
  await guide('first-reward-title', 3);
  const popup = page.locator('.treasure-attraction .chest-attraction-lab__badge-popup');
  await expect(popup).toHaveCSS('position', 'fixed', {timeout:15000});
  const reloaded = page.waitForEvent('domcontentloaded');
  const interrupted = await popup.evaluate(el => {
    const src = el.querySelector('img').getAttribute('src');
    if (el.style.position !== 'fixed') throw new Error('Flight finished before reload');
    location.reload();
    return src;
  });
  await reloaded;
  const restored = await page.evaluate(() => ({ before:JSON.parse(sessionStorage.getItem('flight-exit')), after:window.onLoadAwards }));
  fs.writeFileSync(info.outputPath('restore.json'),JSON.stringify(restored,null,2));
  expect(restored.after).toEqual(restored.before.awards);
  expect(restored.after[0].state).toBe('playing');
  await expect(page.locator('[aria-labelledby="first-theme-title"]')).toBeVisible({timeout:60000});
  const flights = await page.evaluate(() => window.flights);
  fs.writeFileSync(info.outputPath('flights.json'), JSON.stringify(flights,null,2));
  const images = flights.map(f => f.src);
  expect(images[0]).toBe(interrupted);
  expect(images).toHaveLength(slugs.length);
  expect(new Set(images).size).toBe(images.length);
  for (const flight of flights) {
    expect(flight.frames).toBeGreaterThan(2);
    expect(flight.gap).toBeLessThan(15);
  }
  expect(visits).toHaveLength(0);
  await expect(popup).toHaveCSS('visibility', 'hidden');
  await capture(page, info, 'landed');
  const canvas = page.locator('.lxp-secret__map canvas');
  const walk = () => canvas.evaluate(el => JSON.parse(el.dataset.walkState || '{}'));
  await expect.poll(async () => (await walk()).distance).toBe(0);
  await guide('first-theme-title', 2);
  await expect.poll(async () => (await walk()).moving,{timeout:12000}).toBe(true);
  await expect.poll(() => visits.length,{timeout:30000}).toBe(1);
  const arrival = await visits[0].json();
  expect(arrival.themes.find(t => t.theme_slug === 'sprout-hill').discovered_at).toBeTruthy();
  expect(arrival.badges.filter(b => b.earned_at).map(b => b.slug).sort()).toEqual([...slugs].sort());
  const tour = await page.evaluate(() => window.tour);
  expect(tour).toEqual([['secret-land-theme-unlocked','sprout'],['secret-land-auto-walk-arrived','sprout']]);
  const state = await walk();
  expect(state.distance).toBeGreaterThan(0);
  await capture(page, info, 'arrival');
  await page.reload();
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('data-walk-state', /"distance":/);
  expect(Number.isFinite((await walk()).distance)).toBe(true);
  expect(await page.evaluate(() => window.onLoadAwards.every(a => a.state === 'complete'))).toBe(true);
  await page.locator('.lxp-secret__badge-book').click();
  const book = page.locator('.lxp-secret__collection--badge-page');
  const found = [];
  await expect(book.locator('.lxp-secret__badge-card.is-earned').first()).toBeVisible();
  for (let n = 1; n <= 12; n++) {
    await expect(book.locator('nav span')).toHaveText(n + ' / 12');
    found.push(...await book.locator('.lxp-secret__badge-card.is-earned img').evaluateAll(imgs => imgs.map(img => img.getAttribute('src'))));
    if (n < 12) await book.getByRole('button',{ name:/다음/ }).click();
  }
  expect(found.sort()).toEqual(images.sort());
  expect(await page.evaluate(() => window.tour)).toEqual([]);
  expect(visits).toHaveLength(1);
  await capture(page, info, 'collection');
  const reopened = await page.context().newPage();
  await page.close();
  const rewards = reopened.waitForResponse(r => r.url().endsWith('/rewards') && r.request().method() === 'GET');
  await reopened.goto(local + '/play/world');
  const snapshot = await (await rewards).json();
  expect(snapshot.badges.filter(b => b.earned_at).map(b => b.slug).sort()).toEqual([...slugs].sort());
  expect(snapshot.themes.find(t => t.theme_slug === 'sprout-hill').discovered_at).toBeTruthy();
  const restoredMap = reopened.locator('.lxp-secret__map canvas');
  await expect(restoredMap).toBeVisible();
  await expect(restoredMap).toHaveAttribute('data-walk-state', /"distance":/);
  await expect(reopened.locator('.lxp-secret__book-earned-badge')).toHaveCount(3);
  await expect(reopened.locator('.first-reward-tutorial [role=dialog]')).toHaveCount(0);
  await expect(reopened.locator('.treasure-attraction .chest-attraction-lab__badge-popup img')).not.toHaveAttribute('src', /badge-/);
  await reopened.close();
  fs.writeFileSync(info.outputPath('visit.json'), JSON.stringify({ tour, state, images, found }, null, 2));
});

test('개발 자유 RPS 문서 이탈 후 재접속 시 종료 중복 방지', async ({ page }, info) => {
  await page.goto('/play');
  await touchHand(page);
  await page.locator('[data-activity-id="RPS"]').click();
  await trial(page, '가위바위보');
  const started = start(page);
  await page.locator('[data-mode="WIN"]').click();
  const response = await started;
  const session = await response.json();
  expect(session.details.data_origin).toBe('synthetic');
  const alt = await page.locator('.piki-opponent-move[data-phase=revealed] img[alt^="피키가 낸"]').getAttribute('alt');
  const result = savedEvent(page, 'round_result');
  await page.getByRole('button', { name:name[Object.keys(beats).find(h => alt.endsWith(name[beats[h]]))], exact:true }).click();
  expect((await result).status()).toBe(201);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pikipick.api.outbox.v1'))[0].events.length)).toBe(0);
  await page.goto('about:blank');
  const status = async () => {
    const saved = await page.request.get(api + '/api/sessions/' + session.id, {
      headers: { Authorization:'Bearer ' + response.request().postDataJSON().session_token },
    });
    return (await saved.json()).session.status;
  };
  await expect.poll(status).toBe('completed');
  // The response body from the original document cannot be read again after navigation.
  const before = await persisted(response, session);
  const replay = savedEvent(page, 'session_ended');
  await page.goto('/play');
  const ack = await replay;
  expect(ack.status()).toBe(200);
  const end = await ack.json();
  expect(end.id).toBe(before.events.find(e => e.event_type === 'session_ended').id);
  expect(end.reward_delta.awarded_badges).toEqual([]);
  await expect.poll(status).toBe('completed');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pikipick.api.outbox.v1')).length)).toBe(0);
  const saved = await persisted(response, session);
  expect(saved.events.map(e => e.id)).toEqual(before.events.map(e => e.id));
  fs.writeFileSync(info.outputPath('exit.json'),JSON.stringify({ id:session.id, before:before.session.status,
    after:saved.session.status, replay:ack.status(), events:saved.events.map(e => [e.id,e.event_type]) }));
});

test('개발 교사와 담당 아동의 배정 놀이 두 가지', async ({ page }, info) => {
  test.setTimeout(210000);
  const day = process.env.PIKIPICK_PLAN_DATE;
  test.skip(!day, 'Supply an unused synthetic fixture calendar day');
  const arts = process.env.PIKIPICK_PLAN_PAIR === 'art';
  const games = arts ? ['가위바위보', '상상'] : process.env.PIKIPICK_PLAN_PAIR === 'math' ? ['수 세기', '숫자'] : ['묵찌빠', '패턴'];
  const actions = [];
  const chain = [];
  let lease, expiry;
  page.on('response', async r => {
    if (r.request().method() !== 'POST' || !/\/(institution-play|sessions|handoff)$/.test(r.url())) return;
    const result = await r.json().catch(() => ({}));
    if (r.url().endsWith('/sessions')) {
      const request = r.request().postDataJSON();
      chain.push({ activity:request.activity_slug, leaseMatches:lease === request.institution_play_token,
        planItem:request.plan_item_id, status:r.status(), session:result.id });
    } else {
      lease = result.institution_play_token;
      expiry ??= result.expires_at;
      chain.push({ next:result.next_item?.activity_slug, status:r.status(),
        sameDeadline:!lease || Date.parse(expiry) === Date.parse(result.expires_at) });
    }
    fs.writeFileSync(info.outputPath('transitions.json'), JSON.stringify(chain, null, 2));
  });
  const slugs = { '묵찌빠': 'MUK_JJI_PPA', '패턴': 'PATTERN', '수 세기': 'FINGER_COUNT', '숫자': 'NUMBER', '가위바위보':'RPS', '상상':'IMAGINATION' };
  page.on('response', async response => {
    if (response.url().endsWith('/events') && response.status() === 201) {
      const e = await response.json().catch(() => null);
      if (e?.event_type === 'round_result') actions.push({ id:e.id, problem:e.details.problem_id, correct:e.success });
    }
  });
  await page.addInitScript(date => {
    const original = Intl.DateTimeFormat.prototype.formatToParts;
    Intl.DateTimeFormat.prototype.formatToParts = function(...args) {
      if (args.length || this.resolvedOptions().timeZone !== 'Asia/Seoul') return original.apply(this, args);
      return original.call(this, new Date(date + 'T12:00:00+09:00'));
    };
  }, day);
  const before = await teacherLogin(page);
  if (!before.execution_evidence.items.some(i => i.data_origin === 'synthetic')) throw new Error('Expected synthetic history');
  const planRead = page.waitForResponse(r => r.url().endsWith('/plans/' + day));
  await page.getByRole('button', { name: '오늘의 놀이 계획', exact:true }).first().click();
  expect((await planRead).status()).toBe(404);
  const form = page.getByRole('region', {name:'오늘의 놀이 계획'});
  const group = form.locator('fieldset').first();
  await expect(group.locator('input[type=checkbox]:checked')).toHaveCount(2, {timeout:10000});
  for (const label of await group.locator('label').all()) {
    const title = await label.innerText();
    if (!games.some(g => title.includes(g))) await label.locator('[type=checkbox]').uncheck();
  }
  for (const game of games) {
    const label = group.locator('label').filter({hasText:game});
    await label.locator('[type=checkbox]').check();
    if (game !== '상상') await label.locator('[type=number]').fill('1');
  }
  const first = await form.locator('ol li').first().innerText();
  if (!first.includes(games[0])) await form.getByLabel('2번째 놀이 위로').click();
  const created = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/plans'));
  await form.getByText('오늘의 계획 저장').click();
  const plan = await (await created).json();
  expect(plan.data_origin).toBe('synthetic');
  expect(plan.items).toHaveLength(2);
  await capture(page, info, 'teacher-plan');
  await form.getByText('이 아동으로 놀이 시작').click();
  await page.waitForURL('**/play');
  await touchHand(page);
  for (const [index, game] of games.entries()) {
    await trial(page, game);
    if (game === '상상') {
      await page.locator('[data-activity-id="IMAGINATION"]').click();
      await makeArt(page, info, 'number-paint');
      const end = page.waitForResponse(r => r.url().endsWith('/handoff') && r.request().method() === 'POST');
      await page.getByRole('button',{name:'다음 놀이',exact:true}).click();
      expect((await end).status()).toBe(200);
      continue;
    }
    if (index === 0) {
      expect(actions).toHaveLength(0);
      await page.locator('[data-activity-id="' + slugs[game] + '"]').click();
    }
    const area = page.locator('.learning-games');
    if (game === '가위바위보') {
      await page.locator('.mode-card[data-mode="WIN"]').click();
      const alt = await page.locator('.piki-opponent-move[data-phase=revealed] img[alt^="피키가 낸"]').getAttribute('alt');
      const correct = name[Object.keys(beats).find(h => alt.endsWith(name[beats[h]]))];
      const end = page.waitForResponse(r => r.url().endsWith('/handoff') && r.request().method() === 'POST');
      await page.getByRole('button', {name:correct,exact:true}).click();
      expect((await end).status()).toBe(200);
      continue;
    }
    await expect(area.locator('.learning-question')).toBeVisible({ timeout: 18000 });
    await capture(page, info, 'assigned-' + index);
    let answer;
    if (game === '묵찌빠') {
      const alt = await area.locator('.piki-opponent-move[data-phase=revealed] img').getAttribute('alt');
      answer = name[Object.keys(beats).find(h => alt.endsWith(name[beats[h]]))];
    } else if (game === '패턴') answer = '동그라미';
    else if (game === '수 세기') answer = (await area.locator('.counting-items').getAttribute('aria-label')).match(/\d+/)[0];
    else {
      const [left, right] = await area.locator('.number-equation strong').allTextContents();
      answer = String((+left + +right) / 2);
    }
    if (index === 0) {
      const wrong = area.locator('.learning-choice').filter({hasNotText: answer}).first();
      const attempt = savedEvent(page,'round_result');
      await wrong.click();
      expect((await attempt).status()).toBe(201);
      await area.locator('.is-retry .primary').click();
    }
    const attempt = savedEvent(page,'round_result');
    await area.getByRole('button', { name: answer, exact:true }).click();
    expect((await attempt).status()).toBe(201);
    const handoff = page.waitForResponse(r => r.url().endsWith('/handoff') && r.request().method() === 'POST');
    await area.locator('.is-correct .primary').click();
    expect((await handoff).ok()).toBeTruthy();
  }
  await expect(page.getByText('오늘의 놀이를 모두 마쳤어요!')).toBeVisible({timeout:15000});
  await capture(page, info, 'assigned-complete');
  const after = await teacherLogin(page);
  const evidence = after.execution_evidence.items.filter(item => plan.items.some(i => i.id === item.item_id));
  expect(evidence).toHaveLength(2);
  expect(evidence.every(i => i.status === 'completed' && i.data_origin === 'synthetic')).toBeTruthy();
  expect(evidence.filter(i => i.completed_rounds === 1)).toHaveLength(arts ? 1 : 2);
  expect(actions.map(a => a.correct)).toEqual(arts ? [true] : [false, true, true]);
  expect(after.summary.attempts - before.summary.attempts).toBe(actions.length);
  const rows = page.locator('.teacher-lms__execution-item').filter({ hasText: day });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: '1/1 완료' })).toHaveCount(arts ? 1 : 2);
  await rows.first().scrollIntoViewIfNeeded();
  await capture(page, info, 'teacher-records');
  fs.writeFileSync(info.outputPath('plan.json'),JSON.stringify({ id:plan.id, day, actions, evidence }, null, 2));
});

const studios = ['number-paint', 'shape-invention', 'mirror-drawing', 'pattern-workshop', 'magic-garden', 'block-workshop'];

async function makeArt(page, info, id) {
  await page.locator('[data-activity="' + id + '"]').click();
  const number = id === 'number-paint';
  const prompt = page.locator('.daily-guidance__panel');
  await expect(page.locator('.daily-guidance__help')).toHaveAttribute('data-feature','imagination-expression');
  if (await prompt.isVisible()) {
    await prompt.getByText('시작할래요').click();
    await paintSample(page);
  }
  if (number) {
    await page.locator('.creative-mode select').selectOption('free');
    await page.locator('.number-paint__grid.is-interactive .number-paint__cell').first().click();
    await expect(page.locator('.number-paint__grid.is-interactive .number-paint__cell.is-painted')).toHaveCount(1);
  } else {
    const canvas = page.locator('.scene-canvas');
    await expect(canvas).toBeVisible();
    await canvas.scrollIntoViewIfNeeded();
    const { x, y } = await canvas.evaluate((svg, block) => {
      const p = svg.createSVGPoint();
      p.x = 50;
      p.y = block ? 82 : 50;
      const screen = p.matrixTransform(svg.getScreenCTM());
      return { x: screen.x, y: screen.y };
    }, id === 'block-workshop');
    await page.mouse.move(x, y);
    await page.mouse.down();
    if (id === 'mirror-drawing') await page.mouse.move(x + 20, y + 10, { steps: 3 });
    await page.mouse.up();
    await expect(canvas.locator('[data-element-id]').first()).toBeVisible();
  }
  const done = page.getByRole('button', { name: number ? '움직여 보기' : '저장하고 움직여 보기', exact:true });
  await done.scrollIntoViewIfNeeded();
  await fits(page, done);
  await capture(page, info, id);
  const event = savedEvent(page,'creative_work_completed');
  await done.click();
  expect((await event).status()).toBe(201);
}

async function paintSample(page) {
  const sample = page.locator('.daily-guidance__practice');
  await expect(sample.getByText('놀이 시작')).toBeDisabled();
  await sample.getByRole('button',{name:'2번 색'}).click();
  await sample.locator('.number-paint__cell').first().click();
  await expect(sample.locator('.is-painted')).toHaveCount(1);
  await sample.getByText('놀이 시작').click();
  await expect(sample).toHaveCount(0);
}

for (const viewport of sizes) test('표현놀이 여섯 작품 완성 및 복원 ' + viewport.width, async ({ browser }, info) => {
  test.setTimeout(240000);
  const page = await browser.newPage({ viewport, hasTouch: viewport.width === 720 });
  page.setDefaultTimeout(18000);
  await page.goto('/play');
  await touchHand(page);
  await expect(page.locator('.activity-selection__grid')).toHaveAttribute('aria-busy','false');
  await page.getByRole('button', { name: '메뉴 열기' }).click();
  await page.getByRole('button', { name: '상상표현놀이' }).click();
  const history = [];
  for (const id of studios) {
    const session = start(page);
    await makeArt(page, info, id);
    const end = savedEvent(page,'session_ended');
    await page.getByRole('button', { name:id === 'number-paint' ? '놀이 고르기' : '돌아가기', exact:true }).click();
    expect((await end).status()).toBe(201);
    const saved = await persisted(await session);
    const completed = saved.events.filter(e => e.event_type === 'creative_work_completed');
    expect(completed).toHaveLength(1);
    expect(completed[0].success).toBeNull();
    expect(completed[0].details.activity_id).toBe(id);
    expect(saved.events.some(e => e.event_type === 'creative_work_saved')).toBeTruthy();
    expect(saved.events.some(e => e.event_type === 'round_result')).toBeFalsy();
    history.push({ id, session:saved.session.id, completed:completed[0].id });
    fs.writeFileSync(info.outputPath('art.json'), JSON.stringify(history, null, 2));
  }
  await page.reload();
  await page.getByRole('button', { name:'내 작품 보기' }).click();
  await expect(page.locator('.creative-gallery__item')).toHaveCount(studios.length);
  await capture(page, info, 'gallery');
  await page.close();
});
