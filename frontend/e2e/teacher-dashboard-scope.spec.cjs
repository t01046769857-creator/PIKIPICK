const { test, expect } = require('@playwright/test');

test('assigned teacher dashboard reads institution play and fails closed until plan schema is verified', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/teacher/login');
  await page.getByLabel('이메일').fill('teacher.fixture@example.invalid');
  await page.getByLabel('비밀번호').fill('safe-test-password');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.waitForURL('**/teacher/dashboard');

  const childId = await page.evaluate(async () => {
    const token = sessionStorage.getItem('pikipick.teacher.access-token.v1');
    const response = await fetch('/__isolated_api/api/teacher/children', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = await response.json();
    return result.children[0].id;
  });

  const teacherRead = page.waitForResponse(response =>
    response.url().includes(`/api/teacher/children/${childId}/dashboard?days=30`));
  await page.goto(`/teacher/children/${childId}`);
  const response = await teacherRead;
  expect(response.status()).toBe(200);
  await expect(page.locator('.teacher-lms')).toBeVisible();
  await expect(page.locator('.teacher-lms__children')).toContainText('담당 아동 1');
  await expect(page.locator('.teacher-lms__dashboard-heading')).toContainText('기관에서 배정된 놀이 기록');

  await page.getByRole('button', { name: '오늘의 놀이 계획' }).first().click();
  await expect(page.getByRole('heading', { name: '계획 기능 상태를 확인할 수 없어요' })).toBeVisible();
  await expect(page.getByRole('button', { name: '오늘의 계획 저장' })).toHaveCount(0);
});
