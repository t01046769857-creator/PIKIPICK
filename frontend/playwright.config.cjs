const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './e2e', timeout: 45000, workers: 1, fullyParallel: false,
  reporter: [['list']], use: { baseURL: process.env.PIKIPICK_E2E_BASE_URL ?? (process.env.PIKIPICK_E2E_PRODUCTION === '1' ? 'http://localhost:5182' : 'http://127.0.0.1:5181'), headless: true,
    launchOptions: { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
    viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
});
