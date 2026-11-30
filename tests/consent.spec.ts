import { test, expect } from '@playwright/test';

/**
 * Bandeau de consentement et Pixel Meta. Actif seulement si le site est construit avec
 * NEXT_PUBLIC_META_PIXEL_ID (sinon : aucun bandeau, aucun Pixel — vérifié par le dernier test).
 */
const withPixel = Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID);
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('consentement publicitaire', () => {
  test.skip(!withPixel, 'site construit sans Pixel Meta');

  test('rien ne se charge avant un choix, refuser est aussi simple qu’accepter', async ({ page }) => {
    const pixelCalls: string[] = [];
    await page.route('https://connect.facebook.net/**', (r) => { pixelCalls.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
    await page.goto('/');
    const banner = page.getByRole('dialog', { name: 'Cookies publicitaires' });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('button', { name: 'Refuser' })).toBeVisible();
    await expect(banner.getByRole('button', { name: 'Accepter' })).toBeVisible();
    expect(pixelCalls).toHaveLength(0);

    await banner.getByRole('button', { name: 'Refuser' }).click();
    await expect(banner).toBeHidden();
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Cookies publicitaires' })).toBeHidden();
    expect(pixelCalls).toHaveLength(0);
  });

  test('accepter charge le Pixel ; le choix se modifie depuis le pied de page', async ({ page }) => {
    const pixelCalls: string[] = [];
    await page.route('https://connect.facebook.net/**', (r) => { pixelCalls.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
    await page.goto('/');
    await page.getByRole('dialog', { name: 'Cookies publicitaires' }).getByRole('button', { name: 'Accepter' }).click();
    await expect.poll(() => pixelCalls.length).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Gérer les cookies' }).click();
    await expect(page.getByRole('dialog', { name: 'Cookies publicitaires' })).toBeVisible();
  });
});

test('sans Pixel configuré : ni bandeau ni lien de gestion', async ({ page }) => {
  test.skip(withPixel, 'site construit avec le Pixel Meta');
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Cookies publicitaires' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gérer les cookies' })).toHaveCount(0);
});
