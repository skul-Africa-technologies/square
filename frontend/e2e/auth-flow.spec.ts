import { expect, test } from '@playwright/test';

test('Google sign-in button renders on login and signup without changing their shells', async ({
  page,
}) => {
  for (const route of ['/login', '/signup']) {
    await page.goto(route);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveCount(0);
    await expect(page.locator('input[inputmode="numeric"]')).toHaveCount(0);
  }
});

test('returning Google user goes directly to Home', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('square.mock-google-existing', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/home$/, { timeout: 15_000 });
  await expect(page.getByText('Set up your profile')).toHaveCount(0);
});

test('unknown Google email on login creates an account and routes to setup', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('square.mock-google-unknown', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/signup\/setup/);
  await expect(page.getByRole('heading', { name: 'Set up your profile' })).toBeVisible();
});

test('new Google signup creates an account only after setup', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('square.mock-google-unknown', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/signup\/setup/);
  await expect(page.getByRole('heading', { name: 'Set up your profile' })).toBeVisible();
  await expect(page).toHaveURL(/\/signup\/setup$/);
  await expect(page.evaluate(() => window.location.hash)).resolves.toBe('');
  await expect(
    page.evaluate(() => sessionStorage.getItem('square.auth-flow.v1'))
  ).resolves.toBeNull();
  await page.getByLabel('Username').fill('google-new-member');
  await expect(page.getByText('#google-new-member is available')).toBeVisible();
  await page.getByLabel('School or institution').click();
  await page.getByPlaceholder('Search').fill('FUT');
  await page.getByRole('option', { name: 'FUT Minna' }).click();
  await page.getByLabel('Date of birth').fill('2000-05-10');
  await page.getByRole('button', { name: 'Choose your avatar' }).click();
  await page.getByRole('button', { name: 'Surprise me' }).click();
  await page.getByRole('button', { name: 'Choose this avatar' }).click();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/home$/, { timeout: 15_000 });
});

test('existing Google account on signup signs in without setup', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('square.mock-google-existing', '1'));
  await page.goto('/signup');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText('Set up your profile')).toHaveCount(0);
});

test('Google callback errors map to friendly copy', async ({ page }) => {
  await page.goto('/login?google_error=failed');
  await expect(page.getByRole('status')).toHaveText(
    "Google sign-in couldn't be completed. Please try again."
  );
  await expect(page.locator('body')).not.toContainText(
    /invalid state|nonce mismatch|id_token|access_denied/i
  );
});

test('error callback param maps to the same friendly copy', async ({ page }) => {
  await page.goto('/login?error=state_missing');
  await expect(page.getByRole('status')).toHaveText(
    "Google sign-in couldn't be completed. Please try again."
  );
  await expect(page.locator('body')).not.toContainText(
    /invalid state|nonce mismatch|id_token|access_denied/i
  );
});

test('login and signup screens retain their layout at desktop and mobile sizes', async ({
  page,
}) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const route of ['/login', '/signup']) {
      await page.goto(route);
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
      await page.screenshot({
        path: `test-results/google-auth-${route.slice(1)}-${viewport.width}.png`,
      });
    }
    await page.addInitScript(() => localStorage.setItem('square.mock-google-unknown', '1'));
    await page.goto('/login');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page).toHaveURL(/\/signup\/setup/);
    await expect(page.getByRole('heading', { name: 'Set up your profile' })).toBeVisible();
    await page.screenshot({ path: `test-results/google-auth-setup-${viewport.width}.png` });
  }
});
