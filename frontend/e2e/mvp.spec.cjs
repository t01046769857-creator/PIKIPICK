const { test, expect } = require('@playwright/test');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const front = process.env.PIKIPICK_E2E_PRODUCTION === '1' ? 'http://localhost:5182' : 'http://127.0.0.1:5181';
const fixture = 'http://127.0.0.1:8012';
const prefix = '/__isolated_api';
let child;

function portInUse() {
  return new Promise(resolve => { const s = net.connect(8012, '127.0.0.1'); s.on('connect', () => { s.destroy(); resolve(true); }); s.on('error', () => resolve(false)); });
}
test.beforeEach(async ({ context }) => {
  if (process.env.PIKIPICK_E2E_PRODUCTION === '1') {
    await context.addInitScript(() => localStorage.setItem('pikipick.api.player.v1', '00000000-0000-4000-8000-000000000101'));
  }
  if (await portInUse()) throw new Error('8012 already in use; refusing to touch an existing service');
  const apiArgs = ['-m', 'backend.isolated_test_server', '--port', '8012', '--reward-scenario'];
  if (process.env.PIKIPICK_E2E_PRODUCTION === '1') apiArgs.push('--production-profile');
  child = spawn('python', apiArgs,
    { cwd: path.resolve(__dirname, '../..'), stdio: 'ignore', windowsHide: true });
  await expect.poll(async () => { try { const r = await fetch(fixture + '/__isolated_identity'); return await r.json(); } catch { return {}; } }, { timeout: 20000 }).toMatchObject({
    mode: 'isolated-memory-v1', profile: process.env.PIKIPICK_E2E_PRODUCTION === '1' ? 'production' : 'development',
  });
  // Every browser request is blocked except the isolated frontend; API calls are
  // routed to the per-test in-memory server, never to the shared 8011 fixture.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== front) return route.abort('blockedbyclient');
    if (url.pathname.startsWith(prefix + '/')) {
      const target = fixture + url.pathname.slice(prefix.length) + url.search;
      try {
        // Preserve the browser-facing origin when forwarding to the isolated API.
        const response = await route.fetch({ url: target, maxRedirects: 0,
          headers: { ...route.request().headers(), origin: front } });
        if (response.status() >= 400) console.log(`API ${route.request().method()} ${url.pathname}: ${response.status()} ${await response.text()}`);
        return route.fulfill({ response });
      }
      catch { return route.abort('failed'); }
    }
    return route.continue();
  });
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus && child && child.exitCode === null) {
    try { await info.attach('isolated-records.json', { body: JSON.stringify(await snapshot(), null, 2), contentType: 'application/json' }); } catch { /* fixture unavailable */ }
  }
  if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
  child = undefined;
});

async function snapshot() {
  const response = await fetch(fixture + '/api/__isolated/records');
  if (!response.ok) throw new Error('isolated records unavailable');
  return response.json();
}
async function waitForEvent(activity, eventType) {
  await expect.poll(async () => (await snapshot()).sessions.some(s => s.activity === activity && s.events.some(e => e.type === eventType)), { timeout: 15000 }).toBeTruthy();
}

test('가위바위보: 선택, 결과, 이벤트 및 종료', async ({ page }) => {
  if (process.env.PIKIPICK_E2E_TABLET === '1') await page.setViewportSize({ width: 720, height: 900 });
  let created;
  page.on('response', async response => {
    if (response.url().endsWith('/api/sessions') && response.request().method() === 'POST' && response.status() === 201) created = await response.json();
  });
  await page.goto('/play/games');
  const guestBefore = await page.evaluate(async () => (await fetch('/__isolated_api/api/guest/session', { credentials: 'include' })).json());
  const rpsCard = page.locator('.activity-card[data-activity-id="RPS"]');
  await expect(rpsCard).toHaveAttribute('aria-label', /놀이 시작/);
  await rpsCard.click();
  await page.locator('[data-mode="WIN"]').click();
  await page.locator('.gesture-button').first().click();
  await expect(page.locator('.game-badge-notice')).toContainText('구름 위 수정 궁전');
  await waitForEvent('rock-paper-scissors', 'round_result');
  const before = await snapshot();
  if (before.sessions.length > 1) console.log('Unexpected multiple RPS sessions:', JSON.stringify(before.sessions.map(s => ({ id: s.id, status: s.status, events: s.events.map(e => e.type) }))));
  const session = before.sessions.find(s => s.activity === 'rock-paper-scissors' && s.events.some(e => e.type === 'round_result'));
  expect(session.events.filter(e => e.type === 'round_result')).toHaveLength(1);
  const result = session.events.find(e => e.type === 'round_result');
  await expect(page.locator('.stars')).toContainText(`성공 ${result.details.success_count}`);
  expect(before.badges).toContain('draft-v1:RPS:experience');
  await expect.poll(() => created?.activity_version_id).toBeTruthy();
  if (process.env.PIKIPICK_E2E_PRODUCTION === '1') {
    expect(created.player_id).not.toBe('00000000-0000-4000-8000-000000000101');
    expect(session.player_id).toBe(created.player_id);
  }
  const versions = await (await fetch(fixture + '/api/activities')).json();
  const rps = versions.activities.find(a => a.slug === 'rock-paper-scissors');
  expect(created.activity_version_id).toBe(rps.versions[0].id);
  await page.getByRole('button', { name: '이전 화면' }).click();
  await waitForEvent('rock-paper-scissors', 'session_ended');
  const after = await snapshot();
  expect(after.sessions.find(s => s.id === session.id).status).toBe('completed');
  expect(new Set(after.badges).size).toBe(after.badges.length);
  await page.reload();
  const guestAfter = await page.evaluate(async () => (await fetch('/__isolated_api/api/guest/session', { credentials: 'include' })).json());
  expect(guestAfter.player_id).toBe(guestBefore.player_id);
  await page.goto('/teacher/demo/child');
  await expect(page.getByRole('note')).toContainText('합성 데이터');
  const own = page.getByRole('region', { name: '내 체험 놀이 기록' });
  await expect(own).toContainText('가위바위보');
  await page.setViewportSize({ width: 720, height: 900 });
  await expect(own).toBeVisible();
});

test('server rewards restore the badge book and secret land without replaying unlocks', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/play/games');
  const rewardState = await page.evaluate(async () => {
    const guest = await (await fetch('/__isolated_api/api/guest/session', { credentials: 'include' })).json();
    const token = (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '');
    const session = await (await fetch('/__isolated_api/api/sessions', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activity_slug: 'finger-count', activity_version: '1.0.0',
        client_session_id: crypto.randomUUID(), player_id: guest.player_id, session_token: token, mode: 'COUNT' }),
    })).json();
    for (let index = 0; index < 6; index += 1) {
      const answer = (index * 3 + 1) % 11;
      await fetch(`/__isolated_api/api/sessions/${session.id}/events`, {
        method: 'POST', credentials: 'include', headers: {
          'Content-Type': 'application/json', Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ client_event_id: crypto.randomUUID(), sequence: index + 1,
          round_index: index + 1, event_type: 'round_result', success: true,
          occurred_at: new Date().toISOString(), details: {
            problem_id: `count-1-${index}`, level: 1, rule_id: 'count-0-10',
            used_hint: false, touch_events: 0, selected_answer: answer, attempt_index: 1,
          } }),
      });
    }
    localStorage.setItem('pikipick.learning.api.last-session.v1', JSON.stringify({ serverId: session.id, token }));
    const rewards = await (await fetch(`/__isolated_api/api/sessions/${session.id}/rewards`, {
      credentials: 'include', headers: { Authorization: `Bearer ${token}` },
    })).json();
    return { sessionId: session.id, earnedBadgeCount: rewards.earned_badge_count,
      firstTheme: rewards.themes.find(theme => theme.theme_slug === 'sprout-hill') };
  });
  expect(rewardState.earnedBadgeCount).toBeGreaterThanOrEqual(4);
  expect(rewardState.firstTheme.unlocked).toBe(true);

  await page.goto('/play/world');
  await expect(page.locator('.secret-land-phaser__canvas canvas')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(500);
  await expect(page.locator('.lxp-secret__unlock-celebration')).toHaveCount(0);
  await expect(page.locator('.lxp-secret__unlock-goal')).toBeVisible();

  await page.locator('.lxp-secret__badge-book').click();
  await expect(page.locator('.lxp-secret__collection--badge-page')).toBeVisible();
  const pageIndicator = page.locator('.lxp-secret__pagination span');
  let badgeCardCount = 0;
  for (let pageNumber = 1; pageNumber <= 12; pageNumber += 1) {
    await expect(pageIndicator).toContainText(`${pageNumber} / 12`);
    badgeCardCount += await page.locator('.lxp-secret__badge-card:not(.lxp-secret__badge-card--placeholder)').count();
    if (pageNumber < 12) await page.locator('.lxp-secret__pagination button').last().click();
  }
  expect(badgeCardCount).toBe(70);

  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto('/play/world', { waitUntil: 'domcontentloaded' });
  const canvas = page.locator('.secret-land-phaser__canvas canvas');
  await expect(canvas).toBeVisible({ timeout: 20000 });
  await canvas.click({ position: { x: 360, y: 450 } });
  await page.keyboard.down('d');
  await page.waitForTimeout(22000);
  await page.keyboard.up('d');
  await expect(page.locator('.lxp-secret__lock-notice')).toBeVisible({ timeout: 5000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const [id, title, slug] of [
  ['MUK_JJI_PPA', '묵찌빠', 'muk-jji-ppa'], ['FINGER_COUNT', '수 세기 놀이', 'finger-count'],
  ['NUMBER', '숫자 놀이', 'number-play'], ['PATTERN', '패턴·순서 놀이', 'pattern-order'],
]) {
  test(`${title}: 화면 선택, 수행 및 기록`, async ({ page }) => {
    await page.goto('/play/games');
    const card = page.locator(`.activity-card[data-activity-id="${id}"]`);
    await expect(card).toHaveAttribute('aria-label', /놀이 시작/);
    await card.click();
    await expect(page.locator('.learning-games')).toBeVisible();
    await page.locator('.learning-choice').first().click();
    await expect(page.locator('.learning-feedback')).toBeVisible();
    await waitForEvent(slug, 'round_result');
    await page.getByRole('button', { name: '놀이 고르기로' }).click();
    await waitForEvent(slug, 'session_ended');
  });
}

test('learning rules: every level and retry attempt are recorded', async ({ page }) => {
  test.setTimeout(180000);
  const games = [
    ['MUK_JJI_PPA', 'muk-jji-ppa'],
    ['FINGER_COUNT', 'finger-count'],
    ['NUMBER', 'number-play'],
    ['PATTERN', 'pattern-order'],
  ];

  for (const [activityId, slug] of games) {
    await page.goto('/play/games');
    await page.locator(`.activity-card[data-activity-id="${activityId}"]`).click();
    const levels = page.locator('.learning-level-picker button');
    const levelCount = await levels.count();

    for (let levelIndex = 0; levelIndex < levelCount; levelIndex += 1) {
      await levels.nth(levelIndex).click();
      if (activityId === 'PATTERN') {
        const choices = page.locator('.learning-choice--pattern');
        await choices.nth(0).click();
        if (levelIndex === levelCount - 1) await choices.nth(1).click();
      } else if (activityId === 'MUK_JJI_PPA') {
        await page.locator('.learning-choice--gesture').first().click();
      } else {
        await page.locator('.learning-number-options .learning-choice').first().click();
      }
      await expect(page.locator('.learning-feedback')).toBeVisible();
      await page.locator('.learning-feedback button.primary').click();
    }

    await page.locator('.learning-games__footer .secondary-action').click();
    await page.waitForTimeout(500);
  }

  await page.goto('/play/games');
  await page.locator('.activity-card[data-activity-id="NUMBER"]').click();
  await page.locator('.learning-level-picker button').first().click();
  const parts = await page.locator('.number-equation strong').allTextContents();
  const correct = Number(parts[0]) + 1;
  const wrong = await page.locator('.learning-number-options .learning-choice').evaluateAll((buttons, expected) => {
    const values = buttons.map(button => Number(button.textContent));
    return values.find(value => value !== expected);
  }, correct);
  await page.locator('.learning-number-options .learning-choice').filter({ hasText: String(wrong) }).click();
  await expect(page.locator('.learning-feedback.is-retry')).toBeVisible();
  await page.locator('.learning-feedback button.primary').click();
  await page.locator('.learning-number-options .learning-choice').filter({ hasText: String(correct) }).click();
  await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();
  await expect.poll(async () => (await snapshot()).sessions.some(item =>
    item.activity === 'number-play' && item.events.some(event => event.type === 'round_result' && event.details.attempt_index === 2)), { timeout: 15000 }).toBeTruthy();

  const data = await snapshot();
  const session = data.sessions.find(item => item.activity === 'number-play' && item.events.some(event => event.details.attempt_index === 2));
  const rounds = session.events.filter(event => event.type === 'round_result');
  expect(rounds.length).toBeGreaterThanOrEqual(2);
  expect(rounds.at(-2).round).toBe(rounds.at(-1).round);
  expect(rounds.at(-2).details.attempt_index).toBe(1);
  expect(rounds.at(-1).details.attempt_index).toBe(2);
  expect(rounds.at(-2).success).toBe(false);
  expect(rounds.at(-1).success).toBe(true);
});

for (const [id, title] of [
  ['number-paint', '알록달록 숫자 그림'], ['shape-invention', '모양으로 상상하기'],
  ['mirror-drawing', '거울 속 마법 그림'], ['pattern-workshop', '반짝반짝 패턴 공방'],
  ['magic-garden', '나만의 마법 정원'], ['block-workshop', '똑딱똑딱 블록 공방'],
]) {
  test(`${title}: 편집, 완성 및 재접속`, async ({ page }) => {
    await page.goto('/play/imagination');
    await page.locator(`[data-activity="${id}"]`).click();
    if (id === 'number-paint') {
      await page.locator('.creative-mode select').selectOption('free');
      await page.locator('.number-paint__grid.is-interactive .number-paint__cell').first().click();
      await expect(page.locator('.number-paint__grid.is-interactive .number-paint__cell.is-painted')).toHaveCount(1);
      await page.getByRole('button', { name: '움직여 보기' }).click();
    } else {
      const canvas = page.locator('.scene-canvas');
      await expect(canvas).toBeVisible();
      await canvas.scrollIntoViewIfNeeded();
      const { x, y } = await canvas.evaluate((svg, isBlock) => {
        const p = svg.createSVGPoint(); p.x = 50; p.y = isBlock ? 82 : 50;
        const screen = p.matrixTransform(svg.getScreenCTM()); return { x: screen.x, y: screen.y };
      }, id === 'block-workshop');
      await page.mouse.move(x, y); await page.mouse.down();
      if (id === 'mirror-drawing') await page.mouse.move(x + 20, y + 10, { steps: 3 });
      await page.mouse.up();
      await expect(canvas.locator('[data-element-id]').first()).toBeVisible();
      await page.getByRole('button', { name: '저장하고 움직여 보기' }).click();
    }
    await waitForEvent('imagination-expression', 'creative_activity_started');
    await waitForEvent('imagination-expression', 'creative_work_saved');
    await waitForEvent('imagination-expression', 'creative_work_completed');
    const data = await snapshot();
    for (const type of ['creative_activity_started', 'creative_work_saved', 'creative_work_completed']) {
      expect(data.sessions.some(s => s.activity === 'imagination-expression' && s.events.some(e => e.type === type && e.details.activity_id === id))).toBeTruthy();
    }
    await page.getByRole('button', { name: id === 'number-paint' ? '놀이 고르기' : '돌아가기', exact: true }).click();
    await waitForEvent('imagination-expression', 'session_ended');
    await page.reload();
    await page.getByRole('button', { name: '내 작품 보기' }).click();
    await expect(page.locator('.creative-gallery__item').first()).toBeVisible();
  });
}
