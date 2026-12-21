const { test, expect } = require('@playwright/test');

test('attached WAV files play in real screens, rhythm loops, and mute stops playback', async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => {
    window.__audioElements = [];
    window.__audioStarted = [];
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      window.__audioElements.push(this);
      this.addEventListener('playing', () => window.__audioStarted.push(new URL(this.src).pathname), { once: true });
      return nativePlay.apply(this, args);
    };
  });
  const audioResponses = [];
  page.on('response', response => {
    if (new URL(response.url()).pathname.startsWith('/audio/')) audioResponses.push({ path: new URL(response.url()).pathname, status: response.status() });
  });

  await page.goto('/play');
  await page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' }).waitFor();
  await page.getByRole('button', { name: '피키 손을 눌러 놀이 시작' }).click({ force: true });
  await page.waitForURL('**/play/games');
  await expect.poll(() => page.evaluate(() => window.__audioStarted), { timeout: 12000 })
    .toContain('/audio/sfx/piki_touch.wav');
  await expect.poll(() => page.evaluate(() => window.__audioStarted), { timeout: 12000 })
    .toContain('/audio/bgm/welcome.wav');

  await page.locator('.activity-card[data-activity-id="RPS"]').click();
  await page.locator('[data-mode="WIN"]').click();
  await expect.poll(() => page.evaluate(() => window.__audioStarted), { timeout: 12000 })
    .toContain('/audio/rhythm/beat_medium.wav');
  await page.locator('.gesture-button').first().click();
  await expect(page.locator('.piki-feedback')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__audioStarted.some(path =>
    /\/audio\/sfx\/(success|retry_gentle)\.wav$/.test(path))), { timeout: 12000 }).toBe(true);

  await page.getByRole('button', { name: '메뉴 열기' }).click();
  await page.getByRole('button', { name: '소리 끄기' }).click();
  await expect.poll(() => page.evaluate(() => window.__audioElements.every(audio => audio.paused)), { timeout: 5000 }).toBe(true);
  expect(audioResponses.length).toBeGreaterThan(0);
  expect(audioResponses.every(response => response.status === 200 || response.status === 206)).toBe(true);
});
