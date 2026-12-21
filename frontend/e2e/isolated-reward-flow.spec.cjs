const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ baseURL, request }) => {
  test.skip(baseURL !== 'http://127.0.0.1:5186', 'Requires the persistent isolated review pair');
  const identity = await request.get('http://127.0.0.1:8016/__isolated_identity');
  expect(await identity.json()).toMatchObject({ mode: 'isolated-file-v1', data_origin: 'synthetic', reward_scenario: true });
});

function eventResponse(page, kind) {
  return page.waitForResponse(r => /\/api\/sessions\/[^/]+\/events$/.test(r.url())
    && r.request().method() === 'POST' && r.request().postDataJSON().event_type === kind);
}

// Use the normal 5186 recorder, without starting or resetting an in-memory fixture.
async function verifyEvents(page, run, expected) {
  const responses = [];
  page.on('response', response => {
    if (/\/api\/sessions\/[^/]+\/events$/.test(response.url()) && response.request().method() === 'POST') {
      responses.push(response);
    }
  });
  await run();
  // The editor can autosave one or more drafts before the completed work.
  const isDraft = e => e.event_type === 'creative_work_saved' && e.details.status === 'draft';
  await expect.poll(() => responses.map(r => r.request().postDataJSON()).filter(e => !isDraft(e)).map(e => e.event_type),
    { timeout: 15000 }).toEqual([...expected, 'session_ended']);
  const requests = responses.map(r => r.request().postDataJSON());
  const sessions = new Set(responses.map(r => r.url().split('/').at(-2)));
  expect(sessions.size).toBe(1);
  expect(new Set(requests.map(e => e.client_event_id)).size).toBe(requests.length);
  for (const response of responses) {
    expect(response.status()).toBe(201);
    expect((await response.json()).client_event_id).toBe(response.request().postDataJSON().client_event_id);
  }
  console.log([...sessions][0], requests.map(e => e.event_type));
  return requests;
}

for (const mode of ['WIN', 'LOSE', 'DRAW']) {
  test('record and finish RPS ' + mode, async ({ page }) => {
    await page.goto('/play/games');
    await page.locator('[data-activity-id="RPS"]').click();
    await page.locator('[data-mode="' + mode + '"]').click();
    const records = await verifyEvents(page, async () => {
      await page.locator('.gesture-button').first().click();
      await expect(page.locator('.piki-feedback')).toBeVisible();
      await expect(page.locator('.game-badge-notice')).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: '이전 화면' }).click();
    }, ['round_result']);
    expect(records[0].details.mode).toBe(mode);
  });
}

for (const [id, count] of [['MUK_JJI_PPA', 4], ['PATTERN', 5]]) {
  test('record and finish all levels ' + id, async ({ page }) => {
    await page.goto('/play/games');
    await page.locator('[data-activity-id="' + id + '"]').click();
    const levels = page.locator('.learning-level-picker button');
    await expect(levels).toHaveCount(count);
    const records = await verifyEvents(page, async () => {
      for (let i = 0; i < count; i++) {
        await levels.nth(i).click();
        const choices = page.locator('.learning-choice');
        await choices.first().click();
        if (id === 'PATTERN' && i === count - 1) await choices.nth(1).click();
        await expect(page.locator('.learning-feedback')).toBeVisible();
        await page.locator('.learning-feedback button.primary').click();
      }
      await page.getByRole('button', { name: '놀이 고르기로' }).click();
    }, Array(count).fill('round_result'));
    expect(records.slice(0, -1).map(r => r.details.level)).toEqual(Array.from({ length: count }, (_, i) => i + 1));
  });
}

for (const id of ['number-paint', 'shape-invention', 'mirror-drawing', 'pattern-workshop', 'magic-garden', 'block-workshop']) {
  test('record and finish creative ' + id, async ({ page }) => {
    await page.goto('/play/imagination');
    const records = await verifyEvents(page, async () => {
      await page.locator('[data-activity="' + id + '"]').click();
      if (id === 'number-paint') {
        await page.locator('.creative-mode select').selectOption('free');
        await page.locator('.number-paint__grid.is-interactive .number-paint__cell').first().click();
        await expect(page.locator('.number-paint__grid.is-interactive .is-painted')).toHaveCount(1);
        await page.getByRole('button', { name: '움직여 보기' }).click();
      } else {
        const canvas = page.locator('.scene-canvas');
        await canvas.scrollIntoViewIfNeeded();
        const point = await canvas.evaluate((svg, y) => {
          const { x: left, y: top } = new DOMPoint(50, y).matrixTransform(svg.getScreenCTM());
          return { left, top };
        }, id === 'block-workshop' ? 82 : 50);
        await page.mouse.move(point.left, point.top);
        await page.mouse.down();
        if (id === 'mirror-drawing') await page.mouse.move(point.left + 20, point.top + 12, { steps: 5 });
        await page.mouse.up();
        await expect(canvas.locator('[data-element-id]').first()).toBeVisible();
        await page.getByRole('button', { name: '저장하고 움직여 보기' }).click();
      }
      await page.getByRole('button', { name: id === 'number-paint' ? '놀이 고르기' : '돌아가기', exact: true }).click();
    }, ['creative_activity_started', 'creative_work_saved', 'creative_work_completed']);
    for (const event of records.slice(0, -1)) expect(event.details.activity_id).toBe(id);
    const saves = records.filter(r => r.event_type === 'creative_work_saved');
    const final = records.at(-2).details;
    expect(final.status).toBe('completed');
    expect(final.content_count).toBeGreaterThan(0);
    expect(saves.at(-1).details).toEqual(final);
    expect(saves.every(r => r.details.work_id === final.work_id)).toBe(true);
    expect(new Set(saves.map(r => r.details.status + ':' + r.details.revision)).size).toBe(saves.length);
    await page.reload();
    await page.getByRole('button', { name: '내 작품 보기' }).click();
    await expect(page.locator('.creative-gallery__item').first()).toBeVisible();
  });
}

test('assigned child retains new awards through manual plan handoff and teacher review', async ({ page }, info) => {
  test.skip(!process.env.PIKIPICK_REVIEW_FIXTURE_PASSWORD, 'Opt-in single run on the fresh synthetic profile');
  test.setTimeout(180000);
  const player = '20000000-0000-4000-8000-000000000001';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const dashboard = () => page.evaluate(async id => {
    const auth = sessionStorage.getItem('pikipick.teacher.access-token.v1');
    const res = await fetch('/__isolated_api/api/teacher/children/' + id + '/dashboard?days=30',
      { headers: { Authorization: 'Bearer ' + auth }, cache: 'no-store' });
    if (!res.ok) throw Error('Dashboard failed: ' + res.status);
    return (await res.json()).execution_evidence.items;
  }, player);
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill(process.env.PIKIPICK_REVIEW_FIXTURE_PASSWORD);
  await page.getByRole('button', { name: '로그인' }).click();
  const fresh = page.locator('[data-review-profile="fresh"]');
  const planPath = '/api/v1/daily/children/' + player + '/plans';
  const getPlan = page.waitForResponse(r => r.url().endsWith(planPath + '/' + today) && r.request().method() === 'GET');
  await fresh.getByRole('link', { name: '이 아동의 기관 놀이 기록 보기' }).click();
  const original = await getPlan;
  test.skip(original.ok(), 'Never replace or play an existing plan');
  expect(original.status()).toBe(404);
  const editor = page.getByRole('region', { name: '오늘의 놀이 계획' });
  await expect(editor.getByRole('status')).toContainText('저장된 계획이 없어요');
  await page.getByLabel('놀이 분량 설정').selectOption('manual');
  const group = page.getByRole('group', { name: '오늘 진행할 필수 놀이' });
  const labels = await group.locator('label').all();
  for (const label of labels) {
    if (!/수 세기 놀이|숫자 놀이/.test(await label.innerText())) await label.locator('[type=checkbox]').uncheck();
  }
  for (const name of ['수 세기 놀이', '숫자 놀이']) {
    await group.locator('label').filter({ hasText: name }).locator('[type=checkbox]').check();
    await editor.getByLabel(name + ' 라운드 분량').fill('1');
  }
  const saved = page.waitForResponse(r => r.url().endsWith(planPath) && r.request().method() === 'POST');
  await editor.getByRole('button', { name: '오늘의 계획 저장' }).click();
  const response = await saved;
  expect(response.status()).toBe(201);
  const plan = await response.json();
  expect(plan.data_origin).toBe('synthetic');
  expect(plan.items.map(i => i.configuration.round_limit)).toEqual([1, 1]);
  console.log('manual plan', plan.id, plan.items.map(i => i.id));
  await expect(editor.getByRole('status')).toContainText('계획을 저장했어요');
  await page.getByRole('button', { name: '이 아동으로 놀이 시작' }).click();
  await page.waitForURL('**/play');
  await page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' }).click({ force: true });
  await page.getByRole('button', { name: '오늘의 놀이 시작' }).click();
  await page.locator('[data-activity-id="FINGER_COUNT"]').click();
  const slugs = [];
  const visits = [];
  page.on('response', r => { if (r.url().endsWith('/discover')) visits.push(r); });
  for (const activity of ['counting', 'number']) {
    const counting = activity === 'counting';
    const prompt = page.locator(counting ? '.counting-items' : '.number-equation strong').first();
    await expect(prompt).toBeVisible({ timeout: 25000 });
    const value = counting ? (await prompt.getAttribute('aria-label')).match(/\d+/)[0] : String(Number(await prompt.innerText()) + 1);
    const result = eventResponse(page, 'round_result');
    await page.getByRole('button', { name: value, exact: true }).click();
    const stored = await result;
    expect(stored.status()).toBe(201);
    const body = await stored.json();
    slugs.push(...body.reward_delta.awarded_badges);
    console.log(activity, stored.url().split('/').at(-2), body.id, body.reward_delta);
    await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();
    await page.locator('.learning-feedback .primary').click();
  }
  await expect(page.getByRole('heading', { name: '오늘의 놀이를 모두 마쳤어요!' })).toBeVisible({ timeout: 25000 });
  const queue = () => page.evaluate(id => JSON.parse(localStorage.getItem('pikipick.reward-animation.v1.' + id) ?? '[]'), player);
  expect((await queue()).map(a => a.slug)).toEqual(slugs);
  expect(slugs.length).toBeGreaterThanOrEqual(2);
  await page.locator('.story-secret-entry').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('놀이를 하다 보면', { timeout: 15000 });
  for (let i = 0; i < 4; i++) await dialog.getByRole('button', { name: i === 3 ? '탐험하기' : '다음' }).click();
  await expect(page.locator('.treasure-attraction .chest-attraction-lab__badge-popup')).toHaveCSS('position', 'fixed', { timeout: 15000 });
  await page.screenshot({ path: info.outputPath('assigned-flight.png') });
  await expect.poll(async () => (await queue()).filter(a => a.state === 'complete').length, { timeout: 55000 }).toBe(slugs.length);
  await expect.poll(() => visits.length, { timeout: 30000 }).toBe(1);
  const snapshot = await visits[0].json();
  expect(snapshot.themes.find(t => t.theme_slug === 'sprout-hill').discovered_at).toBeTruthy();
  expect(snapshot.badges.filter(b => slugs.includes(b.slug) && b.earned_at)).toHaveLength(slugs.length);
  await page.locator('.lxp-secret__badge-book').click();
  await expect(page.locator('.lxp-secret__badge-card.is-earned').first()).toBeVisible();
  const evidence = (await dashboard()).filter(e => plan.items.some(i => i.id === e.item_id));
  expect(evidence).toHaveLength(2);
  await page.goto('/__review/teacher/' + player);
  for (const entry of evidence) {
    expect(entry).toMatchObject({ data_origin: 'synthetic', status: 'completed', completed_rounds: 1,
      confirmed_rounds: 1, remaining_rounds: 0, attempt_count: 1, independent_attempt_count: 1 });
    const panel = page.locator('.teacher-lms__execution-item').filter({ hasText: today }).filter({ hasText: entry.activity_title });
    await expect(panel).toContainText('1/1 완료', { timeout: 15000 });
    await expect(panel).toContainText('합성 검수 기록');
    await expect(panel).toContainText('독립 수행 시도1');
  }
  await page.screenshot({ path: info.outputPath('assigned-teacher.png'), fullPage: true });
});

test('slow catalog and interrupted flight preserve two awards below the first unlock', async ({ page }) => {
  test.setTimeout(80000);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/api/content-catalog', async route => {
    await gate;
    await route.continue();
  });
  const visits = [];
  page.on('request', request => { if (request.url().endsWith('/discover')) visits.push(request); });
  const guest = page.waitForResponse(r => r.url().endsWith('/api/guest/session'));
  const card = page.locator('[data-activity-id="FINGER_COUNT"]');
  try {
    await page.goto('/play/games', { waitUntil: 'domcontentloaded' });
    await expect(card).toBeDisabled();
  } finally {
    release();
  }
  await card.click();
  const question = page.locator('.counting-items');
  await expect(question).toBeVisible({ timeout: 15000 });
  const response = eventResponse(page, 'round_result');
  const answer = (await question.getAttribute('aria-label')).match(/\d+/)[0];
  await page.getByRole('button', { name: answer, exact: true }).click();
  const stored = await response;
  expect(stored.status()).toBe(201);
  const { reward_delta } = await stored.json();
  expect(reward_delta.awarded_badges).toHaveLength(2);
  expect(reward_delta.unlocked_themes).toEqual([]);
  const duplicate = await page.request.fetch(stored.request());
  expect(duplicate.status()).toBe(200);
  expect((await duplicate.json()).reward_delta).toMatchObject({ awarded_badges: [], unlocked_themes: [] });
  const { player_id } = await (await guest).json();
  const queue = () => page.evaluate(p => JSON.parse(localStorage.getItem('pikipick.reward-animation.v1.' + p) ?? '[]'), player_id);
  await expect.poll(async () => (await queue()).map(e => e.slug)).toEqual(reward_delta.awarded_badges);
  await page.locator('.story-secret-entry').click();
  await page.getByRole('dialog').getByRole('button', { name: '건너뛰기' }).click();
  const popup = page.locator('.treasure-attraction .chest-attraction-lab__badge-popup');
  await expect(popup).toHaveCSS('position', 'fixed', { timeout: 15000 });
  expect((await queue())[0].state).toBe('playing');
  const restored = page.waitForResponse(r => r.url().endsWith('/rewards') && r.status() === 200);
  await page.reload();
  const snapshot = await (await restored).json();
  expect(snapshot.badges.filter(b => b.earned_at).map(b => b.slug).sort()).toEqual([...reward_delta.awarded_badges].sort());
  expect(snapshot.themes.filter(t => t.unlocked_at)).toHaveLength(0);
  await expect.poll(async () => (await queue()).filter(e => e.state === 'complete').map(e => e.slug),
    { timeout: 30000 }).toEqual(reward_delta.awarded_badges);
  await expect(page.locator('.lxp-secret__unlock-goal')).toContainText(/새싹 언덕.*2개/);
  expect(visits).toHaveLength(0);
});

test('real guest awards survive a lost snapshot and land before the first theme visit', async ({ page }, info) => {
  test.setTimeout(150000);
  if (process.env.PIKIPICK_E2E_TABLET === '1') await page.setViewportSize({ width: 720, height: 900 });
  const guest = page.waitForResponse(r => r.url().endsWith('/api/guest/session'));
  const session = page.waitForResponse(r => r.url().endsWith('/api/sessions') && r.request().method() === 'POST');
  const visits = [];
  page.on('response', r => {
    if (r.url().endsWith('/discover')) visits.push(r);
  });
  await page.addInitScript(() => {
    window.tour = [];
    window.flights = {};
    const track = () => {
      const popup = document.querySelector('.treasure-attraction .chest-attraction-lab__badge-popup');
      if (popup?.style.position === 'fixed') {
        const src = popup.querySelector('img').src;
        const slot = Array.from(document.querySelectorAll('.lxp-secret__book-earned-badge')).find(img => img.src === src);
        if (slot) {
          const a = popup.getBoundingClientRect();
          const b = slot.getBoundingClientRect();
          const flight = window.flights[src] ??= { frames: 0, distance: Infinity };
          flight.frames++;
          flight.distance = Math.min(flight.distance, Math.hypot(a.x + a.width / 2 - b.x - b.width / 2,
            a.y + a.height / 2 - b.y - b.height / 2));
        }
      }
      requestAnimationFrame(track);
    };
    requestAnimationFrame(track);
    for (const type of ['reward-animation-updated', 'secret-land-theme-unlocked', 'secret-land-auto-walk-arrived']) {
      window.addEventListener('pikipick:' + type, e => window.tour.push([type, e.detail?.themeId]));
    }
  });
  await page.goto('/play/games');
  await page.locator('[data-activity-id="FINGER_COUNT"]').click();
  await expect(page.locator('.counting-items')).toBeVisible({ timeout: 15000 });
  let failedSnapshots = 0;
  await page.route('**/api/sessions/*/rewards', async route => {
    failedSnapshots++;
    await route.fulfill({ status: 503, json: { detail: 'isolated snapshot unavailable' } });
  }, { times: 1 });
  const slugs = [];
  const themes = [];
  for (let i = 0; i < 6; i++) {
    const value = (await page.locator('.counting-items').getAttribute('aria-label')).match(/\d+/)[0];
    const response = eventResponse(page, 'round_result');
    await page.getByRole('button', { name: value, exact: true }).click();
    const result = await response;
    expect(result.status()).toBe(201);
    const { reward_delta } = await result.json();
    slugs.push(...reward_delta.awarded_badges);
    themes.push(...reward_delta.unlocked_themes);
    await expect(page.locator('.learning-feedback.is-correct')).toBeVisible();
    if (i < 5) await page.locator('.learning-feedback .primary').click();
  }
  const { player_id } = await (await guest).json();
  const { id } = await (await session).json();
  const queue = () => page.evaluate(p => JSON.parse(localStorage.getItem('pikipick.reward-animation.v1.' + p) ?? '[]'), player_id);
  console.log({ player_id, id, slugs, themes, queue: await queue() });
  expect(failedSnapshots).toBe(1);
  expect(slugs.length).toBeGreaterThanOrEqual(4);
  expect(new Set(slugs).size).toBe(slugs.length);
  expect(themes).toEqual(['sprout-hill']);
  await expect.poll(async () => (await queue()).map(a => a.slug)).toEqual(slugs);
  await expect(page.locator('.story-secret-entry b')).toBeVisible();
  await expect(page.locator('.game-badge-notice')).toBeVisible();
  await page.locator('.story-secret-entry').click();
  const tutorial = page.getByRole('dialog');
  await expect(tutorial).toContainText('놀이를 하다 보면', { timeout: 15000 });
  for (let i = 0; i < 4; i++) await tutorial.getByRole('button', { name: i === 3 ? '탐험하기' : '다음' }).click();
  const canvas = page.locator('.lxp-secret__map canvas');
  await expect(page.locator('.game-badge-notice')).toHaveCount(0);
  const readWalk = () => canvas.evaluate(el => JSON.parse(el.dataset.walkState || '{}'));
  const popup = page.locator('.treasure-attraction .chest-attraction-lab__badge-popup');
  const images = [];
  for (const slug of slugs) {
    await expect.poll(async () => (await queue()).find(a => a.slug === slug)?.state, { timeout: 15000 }).toBe('playing');
    await expect(popup).toHaveCSS('position', 'fixed', { timeout: 15000 });
    const src = await popup.locator('img').getAttribute('src');
    await expect(page.locator('.lxp-secret__book-earned-badge').evaluateAll(
      (imgs, value) => imgs.some(img => img.getAttribute('src') === value && img.getBoundingClientRect().width > 0),
      src)).resolves.toBe(true);
    expect(images).not.toContain(src);
    images.push(src);
    if (images.length === 1) await page.screenshot({ path: info.outputPath('flight.png') });
    expect(visits).toHaveLength(0);
    await expect.poll(async () => (await queue()).find(a => a.slug === slug)?.state, { timeout: 10000 }).toBe('complete');
  }
  const events = () => page.evaluate(() => window.tour);
  console.log(await events());
  await expect.poll(async () => (await events()).filter(([name]) => name === 'secret-land-theme-unlocked').length,
    { timeout: 12000 }).toBe(1);
  expect((await events()).findIndex(([name]) => name === 'secret-land-theme-unlocked')).toBe(slugs.length * 2);
  const from = await readWalk();
  await expect.poll(async () => (await readWalk()).moving, { timeout: 10000 }).toBe(true);
  await expect.poll(async () => (await events()).filter(([name]) => name === 'secret-land-auto-walk-arrived'),
    { timeout: 30000 }).toEqual([['secret-land-auto-walk-arrived', 'sprout']]);
  const to = await readWalk();
  expect(to.distance).toBeGreaterThan(from.distance);
  await expect.poll(() => visits.length).toBe(1);
  expect(visits[0].ok()).toBe(true);
  const snapshot = await visits[0].json();
  expect(snapshot.themes.find(t => t.theme_slug === 'sprout-hill').discovered_at).toBeTruthy();
  expect(snapshot.badges.filter(b => b.earned_at).map(b => b.slug).sort()).toEqual([...slugs].sort());
  console.log({ from: from.distance, to: to.distance, landed: images.length });
  await page.screenshot({ path: info.outputPath('arrival.png') });
  const flights = await page.evaluate(() => Object.values(window.flights));
  console.log({ flights });
  expect(flights.length).toBe(slugs.length);
  for (const flight of flights) {
    expect(flight.frames).toBeGreaterThan(2);
    expect(flight.distance).toBeLessThan(15);
  }
  const bookArt = await page.locator('.lxp-secret__badge-book-art').boundingBox();
  for (const img of await page.locator('.lxp-secret__book-earned-badge').all()) {
    const badge = await img.boundingBox();
    expect(badge.x + badge.width).toBeLessThanOrEqual(bookArt.x + bookArt.width);
    expect(badge.y + badge.height).toBeLessThanOrEqual(bookArt.y + bookArt.height);
  }
  await page.reload();
  await expect(page.locator('.lxp-secret__badge-book-art img').nth(1)).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => Number.isFinite((await readWalk()).distance)).toBe(true);
  await page.locator('.lxp-secret__badge-book-art').click();
  const book = page.locator('.lxp-secret__collection--badge-page');
  await expect(book).toBeVisible();
  await expect(book.locator('.lxp-secret__badge-card.is-earned').first()).toBeVisible();
  const found = [];
  for (let i = 1; i <= 12; i++) {
    await expect(book.locator('nav span')).toHaveText(i + ' / 12');
    found.push(...await book.locator('.lxp-secret__badge-card.is-earned img').evaluateAll(list => list.map(img => img.getAttribute('src'))));
    if (i < 12) await book.getByRole('button', { name: /다음/ }).click();
  }
  expect(found.sort()).toEqual(images.sort());
  expect(await events()).toEqual([]);
  expect(visits).toHaveLength(1);
});
