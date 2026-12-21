const { test, expect } = require('@playwright/test');

async function finishGuide(page, kind) {
  const treasure = kind === 'treasure';
  const dialog = page.locator(treasure ? '[aria-labelledby="first-reward-title"]' : '[aria-labelledby="first-theme-title"]');
  const count = treasure ? 3 : 2;
  await expect(dialog).toContainText(treasure ? '놀이를 하다 보면' : '배지를 모으면');
  for (let step = 1; step <= count; step++) {
    await expect(dialog.locator('.first-reward-tutorial__progress')).toHaveText(step + ' / ' + count);
    await dialog.getByRole('button', { name: step === count ? '탐험하기' : '다음', exact: true }).click();
  }
  await expect(dialog).toBeHidden();
}

test('server-confirmed badge notice is large, non-blocking, and keeps a direct secret-land entry', async ({ page }) => {
  await page.addInitScript(() => {
    window.__rewardAudioStarted = [];
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      this.addEventListener('playing', () => window.__rewardAudioStarted.push(new URL(this.src).pathname), { once: true });
      return nativePlay.apply(this, args);
    };
  });
  await page.goto('/play');
  await page.getByRole('button', { name: /놀이 시작/ }).evaluate(button => button.click());
  await expect(page.locator('.app-shell--game-flow')).toBeVisible();
  await page.evaluate(() => {
    const slug = 'draft-v1:RPS:experience';
    window.dispatchEvent(new CustomEvent('pikipick:badge-earned', {
      detail: { slugs: [slug], snapshot: { badges: [{ slug, earned_at: new Date().toISOString() }] } },
    }));
  });

  const notice = page.locator('.game-badge-notice');
  await expect(notice).toContainText('배지를 찾았어요!');
  await expect.poll(() => page.evaluate(() => window.__rewardAudioStarted), { timeout: 12000 })
    .toContain('/audio/attraction/badge_earned.wav');
  await expect(notice.locator('img').first()).toHaveJSProperty('complete', true);
  await expect(notice).toHaveCSS('pointer-events', 'none');
  const dimensions = await notice.boundingBox();
  expect(dimensions).not.toBeNull();
  expect(dimensions.width).toBeGreaterThan(250);
  expect(dimensions.height).toBeGreaterThan(200);

  await page.getByRole('button', { name: /비밀나라/ }).click();
  await expect(page).toHaveURL(/\/play\/world$/);
  await expect(page.locator('.lxp-secret')).toBeVisible();
});

test('mock award plays the chest-to-book movement and leaves the earned badge in the book', async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('/play');
  await page.getByRole('button', { name: /놀이 시작/ }).evaluate(button => button.click());
  await page.getByRole('button', { name: /비밀나라/ }).click();
  await expect(page.locator('.lxp-secret')).toBeVisible();
  await expect(page.locator('.treasure-attraction')).toBeVisible();
  await expect(page.locator('.treasure-attraction__fallback, .treasure-attraction canvas').first()).toBeVisible({ timeout: 15000 });

  const slugs = ['draft-v1:RPS:experience', 'draft-v1:muk-jji-ppa:experience'];
  await page.evaluate(slugValues => {
    const badges = slugValues.map((slug, index) => ({ slug, title: `검수 배지 ${index + 1}`, earned_at: new Date(Date.now() + index).toISOString() }));
    const snapshot = {
      schema_ready: true,
      earned_badge_count: badges.length,
      badges,
      themes: [{ theme_slug: 'sprout-hill', theme_name: '새싹 언덕', theme_order: 1, required_badges: 4, is_active: true, unlocked: false }],
    };
    window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
    window.dispatchEvent(new CustomEvent('pikipick:badge-earned', { detail: { slugs: slugValues, snapshot } }));
  }, slugs);

  const popup = page.locator('.treasure-attraction .chest-attraction-lab__badge-popup');
  const tutorial = page.getByRole('dialog');
  await expect(tutorial).toContainText('놀이를 하다 보면');
  await finishGuide(page, 'treasure');
  await expect(popup.locator('img')).toHaveAttribute('src', /badge-01/, { timeout: 10000 });
  await expect(popup).toHaveCSS('position', 'fixed', { timeout: 15000 });
  const positions = new Set();
  for (let index = 0; index < 5; index += 1) {
    positions.add(await popup.evaluate(element => `${element.style.left}|${element.style.top}`));
  await page.waitForTimeout(220);
  }
  expect(positions.size).toBeGreaterThan(2);
  await expect(popup).toHaveCSS('visibility', 'hidden', { timeout: 12000 });
  await expect(page.locator('.lxp-secret__badge-book-art img').nth(1)).toBeVisible();
  await expect(popup.locator('img')).toHaveAttribute('src', /badge-02/, { timeout: 12000 });
  await expect(popup).toHaveCSS('position', 'fixed', { timeout: 12000 });
  await expect(popup).toHaveCSS('visibility', 'hidden', { timeout: 12000 });
  await expect(page.locator('.lxp-secret__badge-book-art img').nth(2)).toBeVisible();
});

test('review-only controls launch two sequential badge animations without backend writes', async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.__rewardSoundEvents = [];
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      this.addEventListener('playing', () => window.__rewardSoundEvents.push({
        path: new URL(this.src).pathname,
        at: performance.now(),
      }), { once: true });
      return nativePlay.apply(this, args);
    };
  });
  await page.goto('/play/world?rewardDebug=1');
  await expect(page).toHaveURL(/rewardDebug=1/);
  const review = page.locator('.reward-interaction-review');
  await expect(review).toBeVisible();
  await expect(review).toContainText('서버 지급·DB 기록에는 영향을 주지 않습니다.');
  await expect(page.locator('.treasure-attraction__fallback, .treasure-attraction canvas').first()).toBeVisible({ timeout: 15000 });

  await review.getByRole('button', { name: '배지 2개 연속' }).click();
  await expect.poll(() => page.evaluate(() => window.__rewardSoundEvents.map(event => event.path)), { timeout: 12000 })
    .toContain('/audio/attraction/chest_appear.wav');
  const popup = page.locator('.treasure-attraction .chest-attraction-lab__badge-popup');
  const tutorial = page.getByRole('dialog');
  await expect(tutorial).toContainText('놀이를 하다 보면');
  await finishGuide(page, 'treasure');

  await expect(popup.locator('img')).toHaveAttribute('src', /badge-01/, { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => window.__rewardSoundEvents.map(event => event.path)), { timeout: 12000 })
    .toContain('/audio/attraction/chest_open.wav');
  await expect(popup).toHaveCSS('position', 'fixed', { timeout: 15000 });
  await expect(popup).toHaveCSS('visibility', 'hidden', { timeout: 15000 });
  await expect(page.locator('.lxp-secret__badge-book-art img').nth(1)).toBeVisible();
  await expect(popup.locator('img')).toHaveAttribute('src', /badge-02/, { timeout: 12000 });
  await expect(popup).toHaveCSS('position', 'fixed', { timeout: 12000 });
  await expect(popup).toHaveCSS('visibility', 'hidden', { timeout: 12000 });
  await expect(page.locator('.lxp-secret__badge-book-art img').nth(2)).toBeVisible();
  const chestOpenTimes = await page.evaluate(() => window.__rewardSoundEvents
    .filter(event => event.path === '/audio/attraction/chest_open.wav')
    .map(event => event.at));
  expect(chestOpenTimes).toHaveLength(2);
  expect(chestOpenTimes[1] - chestOpenTimes[0]).toBeGreaterThan(1000);
});

test('review scenario keeps the approved 4-badge theme threshold and shows the unlock reaction', async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.__themeSoundPaths = [];
    window.__secretLandAutoEvents = [];
    for (const type of ['pikipick:secret-land-theme-unlocked', 'pikipick:secret-land-auto-walk-arrived']) {
      window.addEventListener(type, event => window.__secretLandAutoEvents.push({ type, at: performance.now(), ...event.detail }));
    }
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      this.addEventListener('playing', () => window.__themeSoundPaths.push(new URL(this.src).pathname), { once: true });
      return nativePlay.apply(this, args);
    };
  });
  await page.goto('/play/world?rewardDebug=1');
  const review = page.locator('.reward-interaction-review');
  await expect(review).toBeVisible();
  await expect(page.locator('.lxp-secret__map canvas')).toBeVisible({ timeout: 20000 });

  await review.getByRole('button', { name: '해금 직전 3/4' }).click();
  await expect(page.locator('.lxp-secret__unlock-goal')).toContainText('새싹 언덕까지 배지 1개!');
  const tutorial = page.getByRole('dialog');
  await expect(tutorial).toBeVisible();
  await finishGuide(page, 'treasure');

  const canvas = page.locator('.lxp-secret__map canvas');
  const readWalkState = () => canvas.evaluate(element => JSON.parse(element.dataset.walkState || '{}'));
  await expect.poll(async () => Number.isFinite((await readWalkState()).distance)).toBe(true);
  const initialWalk = await readWalkState();
  await review.getByRole('button', { name: '새싹 언덕 해금 4/4' }).click();
  await finishGuide(page, 'theme');
  await expect(page.locator('.lxp-secret__unlock-celebration')).toContainText('새싹 언덕', { timeout: 15000 });
  await expect(page.locator('.lxp-secret__unlock-goal')).toContainText('새싹 언덕으로 걸어가는 중!');
  await expect.poll(async () => {
    const state = await readWalkState();
    return state.moving === true && state.distance > initialWalk.distance;
  }, { timeout: 12000 }).toBe(true);
  await expect(page.locator('.lxp-secret__unlock-goal')).toContainText('새싹 언덕에 도착했어요!', { timeout: 20000 });
  await expect.poll(() => page.evaluate(() => window.__secretLandAutoEvents.filter(event => event.type === 'pikipick:secret-land-auto-walk-arrived').length), { timeout: 20000 }).toBe(1);
  const finalWalk = await readWalkState();
  expect(finalWalk.distance).toBeGreaterThan(initialWalk.distance);
  await expect.poll(async () => (await readWalkState()).moving).toBe(false);
  expect(await page.evaluate(() => window.__secretLandAutoEvents.filter(event => event.type === 'pikipick:secret-land-theme-unlocked').length)).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: {
    schema_ready: true,
    earned_badge_count: 4,
    themes: [
      { theme_slug: 'sprout-hill', theme_name: '새싹 언덕', theme_order: 1, required_badges: 4, is_active: true, unlocked: true, discovered_at: new Date().toISOString() },
      { theme_slug: 'magic-spring', theme_name: '마법 샘', theme_order: 2, required_badges: 8, is_active: true, unlocked: false },
      { theme_slug: 'rainbow-bridge', theme_name: '무지개 다리', theme_order: 3, required_badges: 11, is_active: true, unlocked: false },
      { theme_slug: 'cloud-garden', theme_name: '구름 정원', theme_order: 4, required_badges: 21, is_active: true, unlocked: false },
      { theme_slug: 'starlight-palace', theme_name: '별빛 궁전', theme_order: 5, required_badges: 34, is_active: true, unlocked: false },
    ],
  } })));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__secretLandAutoEvents.filter(event => event.type === 'pikipick:secret-land-theme-unlocked').length)).toBe(1);
  expect((await readWalkState()).moving).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__themeSoundPaths), { timeout: 12000 })
    .toContain('/audio/attraction/theme_unlock.wav');
});

test('multiple unlocked themes use the same real route walk and camera follow in order', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.__secretLandAutoEvents = [];
    for (const type of ['pikipick:secret-land-theme-unlocked', 'pikipick:secret-land-auto-walk-arrived']) {
      window.addEventListener(type, event => window.__secretLandAutoEvents.push({ type, at: performance.now(), ...event.detail }));
    }
  });
  await page.goto('/play/world?rewardDebug=1');
  const review = page.locator('.reward-interaction-review');
  await expect(review).toBeVisible();
  const canvas = page.locator('.lxp-secret__map canvas');
  await expect(canvas).toBeVisible({ timeout: 20000 });
  const readWalkState = () => canvas.evaluate(element => JSON.parse(element.dataset.walkState || '{}'));
  await expect.poll(async () => Number.isFinite((await readWalkState()).cameraX)).toBe(true);
  const initialWalk = await readWalkState();

  await review.getByRole('button', { name: '마법 샘 해금 8/8' }).click();
  await finishGuide(page, 'treasure');
  await finishGuide(page, 'theme');
  await expect.poll(async () => {
    const state = await readWalkState();
    return state.moving === true && state.distance > initialWalk.distance;
  }, { timeout: 12000 }).toBe(true);
  await expect.poll(async () => Math.abs((await readWalkState()).cameraX - initialWalk.cameraX) > 5, { timeout: 45000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__secretLandAutoEvents.filter(event => event.type === 'pikipick:secret-land-auto-walk-arrived').length), { timeout: 30000 }).toBe(1);
  await expect(page.locator('.lxp-secret__unlock-goal')).toContainText('새싹 언덕에 도착했어요!');
  await expect.poll(() => page.evaluate(() => window.__secretLandAutoEvents
    .some(event => event.type === 'pikipick:secret-land-theme-unlocked' && event.themeId === 'spring')), { timeout: 7000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__secretLandAutoEvents.filter(event => event.type === 'pikipick:secret-land-auto-walk-arrived').length), { timeout: 60000 }).toBe(2);
  const events = await page.evaluate(() => window.__secretLandAutoEvents);
  const firstArrival = events.find(event => event.type === 'pikipick:secret-land-auto-walk-arrived' && event.themeId === 'sprout');
  const nextUnlock = events.find(event => event.type === 'pikipick:secret-land-theme-unlocked' && event.themeId === 'spring');
  expect(nextUnlock.at - firstArrival.at).toBeGreaterThanOrEqual(2200);
  const arrivals = await page.evaluate(() => window.__secretLandAutoEvents
    .filter(event => event.type === 'pikipick:secret-land-auto-walk-arrived').map(event => event.label));
  expect(arrivals).toEqual(['새싹 언덕', '마법 샘']);
  expect(await page.evaluate(() => window.__secretLandAutoEvents.filter(event => event.type === 'pikipick:secret-land-theme-unlocked').length)).toBe(2);
});

test('tablet reward review keeps the chest and flying badge inside the viewport', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 720, height: 900 });
  await page.addInitScript(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('/play/world?rewardDebug=1');
  const review = page.locator('.reward-interaction-review');
  await expect(review).toBeVisible();
  const reviewBox = await review.boundingBox();
  expect(reviewBox).not.toBeNull();
  expect(reviewBox.x).toBeGreaterThanOrEqual(0);
  expect(reviewBox.x + reviewBox.width).toBeLessThanOrEqual(720);
  expect(reviewBox.y + reviewBox.height).toBeLessThanOrEqual(900);

  await expect(page.locator('.treasure-attraction__fallback, .treasure-attraction canvas').first()).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => {
    const popup = document.querySelector('.treasure-attraction .chest-attraction-lab__badge-popup');
    if (!popup) throw new Error('Reward badge animation element is missing');
    const trace = { started: false, completed: false, points: [] };
    window.__badgeMotionTrace = trace;
    const timer = window.setInterval(() => {
      const style = getComputedStyle(popup);
      if (style.position === 'fixed' && style.visibility !== 'hidden') {
        trace.started = true;
        const rect = popup.getBoundingClientRect();
        trace.points.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      }
      if (trace.started && style.visibility === 'hidden') {
        trace.completed = true;
        window.clearInterval(timer);
      }
    }, 30);
  });
  await review.getByRole('button', { name: '첫 배지 1개' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await finishGuide(page, 'treasure');

  const popup = page.locator('.treasure-attraction .chest-attraction-lab__badge-popup');
  await expect.poll(() => page.evaluate(() => window.__badgeMotionTrace?.started), { timeout: 15000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__badgeMotionTrace?.completed), { timeout: 15000 }).toBe(true);
  const trace = await page.evaluate(() => window.__badgeMotionTrace);
  expect(trace?.points.length ?? 0).toBeGreaterThan(2);
  for (const point of trace?.points ?? []) {
    expect(point.x).toBeGreaterThanOrEqual(0);
    expect(point.y).toBeGreaterThanOrEqual(0);
    expect(point.x + point.width).toBeLessThanOrEqual(720);
    expect(point.y + point.height).toBeLessThanOrEqual(900);
  }
  await expect(popup).toHaveCSS('visibility', 'hidden', { timeout: 15000 });
  await expect(page.locator('.lxp-secret__badge-book-art img').nth(1)).toBeVisible();
});
