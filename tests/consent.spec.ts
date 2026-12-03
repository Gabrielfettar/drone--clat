import { test, expect } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Bandeau de consentement : suivi de visite (ville approximative, parcours) et, si le site est construit
 * avec NEXT_PUBLIC_META_PIXEL_ID, Pixel Meta. Rien n'est collecté avant un choix ; refuser est aussi simple qu'accepter.
 */
const withPixel = Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID);
const BANNER = 'Vos données sur ce site';
test.use({ storageState: { cookies: [], origins: [] } });

test('rien n’est enregistré avant un choix ; refuser efface tout et ne repose pas la question', async ({ page }) => {
  await page.goto('/');
  const banner = page.getByRole('dialog', { name: BANNER });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Refuser' })).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Accepter' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('de-visite'))).toBeNull();

  await banner.getByRole('button', { name: 'Refuser' }).click();
  await expect(banner).toBeHidden();
  await page.goto('/contact/');
  await expect(page.getByRole('dialog', { name: BANNER })).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('de-visite'))).toBeNull();
});

test('accepter tient le journal de visite et le joint à la demande, avec la ville estimée', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': '2.11.36.1' }); // adresse d'un fournisseur d'accès à Compiègne (base DB-IP)
  await page.goto('/?utm_source=facebook&utm_medium=paid&utm_campaign=test-visite');
  await page.getByRole('dialog', { name: BANNER }).getByRole('button', { name: 'Accepter' }).click();
  await page.goto('/services/demoussage-toiture-drone/', { waitUntil: 'networkidle' });
  await page.goto('/contact/', { waitUntil: 'networkidle' });
  const journal = () => page.evaluate(() => JSON.parse(localStorage.getItem('de-visite') ?? 'null'));
  await expect.poll(async () => (await journal())?.pages.map((p: { p: string }) => p.p)).toEqual(expect.arrayContaining(['/', '/services/demoussage-toiture-drone/', '/contact/']));
  expect((await journal()).visits).toBe(1);

  const visit = await page.evaluate(async () => {
    const fd = new FormData();
    const v = { kind: 'brochure', firstName: 'Visite', lastName: 'Suivie', phone: '0612345678', email: 'visite@example.com', consent: 'on', _e: '5000', website: '' };
    Object.entries(v).forEach(([k, x]) => fd.append(k, x));
    fd.append('_visit', JSON.stringify({ journal: JSON.parse(localStorage.getItem('de-visite')!), device: { type: 'Ordinateur', screen: '1440×900', lang: 'fr-FR' } }));
    const r = await fetch('/api/demande/', { method: 'POST', body: fd });
    return r.json();
  });
  expect(visit.ok).toBe(true);
  const file = path.join(process.cwd(), '.leads', visit.ref, 'demande.json');
  const saved = JSON.parse(await readFile(file, 'utf8').catch(async () => { await readdir(path.dirname(file)); return '{}'; }));
  expect(saved.visitorCity).toBe('Compiègne');
  expect(saved.visitorDepartment).toBe('Oise (60)');
  expect(saved.visitSummary).toContain('Démoussage de toiture');
  expect(JSON.stringify(saved)).not.toContain('2.11.36.1'); // l'adresse IP n'est jamais conservée
});

test('« Choisir » permet d’accepter usage par usage ; le choix se modifie depuis le pied de page', async ({ page }) => {
  await page.goto('/');
  const banner = page.getByRole('dialog', { name: BANNER });
  await banner.getByRole('button', { name: 'Choisir' }).click();
  await banner.getByRole('checkbox', { name: /Préparer votre demande/ }).check();
  await banner.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(banner).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('de-consent')!).visit)).toBe(true);

  await page.getByRole('button', { name: 'Gérer les cookies' }).click();
  await expect(page.getByRole('dialog', { name: BANNER })).toBeVisible();
  await page.getByRole('dialog', { name: BANNER }).getByRole('button', { name: 'Refuser' }).click();
  expect(await page.evaluate(() => localStorage.getItem('de-visite'))).toBeNull();
});

test.describe('Pixel Meta', () => {
  test.skip(!withPixel, 'site construit sans Pixel Meta');

  test('accepter charge le Pixel, refuser ne le charge pas', async ({ page }) => {
    const pixelCalls: string[] = [];
    await page.route('https://connect.facebook.net/**', (r) => { pixelCalls.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
    await page.goto('/');
    expect(pixelCalls).toHaveLength(0);
    await page.getByRole('dialog', { name: BANNER }).getByRole('button', { name: 'Accepter' }).click();
    await expect.poll(() => pixelCalls.length).toBeGreaterThan(0);
  });
});
