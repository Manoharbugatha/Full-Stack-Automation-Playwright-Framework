import { test, expect } from '@playwright/test';
import { LoginPage } from '../../pages/Web/LoginPage.js';

test.describe('Civilbook UAT Automated Suite', () => {
  test('Verify Admin Login & Zero Backend API Errors', async ({ page }) => {
    const failedApis = [];
    page.on('response', (res) => {
      if (res.status() >= 400) failedApis.push(`${res.status()} ${res.url()}`);
    });

    const loginPage = new LoginPage(page);
    await loginPage.open('https://uat.civilbook.in/login');
    await loginPage.login('Admin@fugenwebtech.com', 'Admin@Civilbook');
    await loginPage.verifyDashboard();

    expect(failedApis, 'No 4xx/5xx API errors expected').toHaveLength(0);
  });
});