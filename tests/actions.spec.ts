import { test, expect } from '@playwright/test';

/** Appels à l'action : brochure, rappel 15 min, rendez-vous, message (enregistrés dans .leads/ en test). */

test('brochure : la fenêtre s’ouvre depuis le héros et confirme l’envoi', async ({ page }) => {
  await page.goto('/');
  await page.locator('.cine-hero [data-action="brochure"]').click();
  const d = page.locator('dialog.act-dialog');
  await expect(d).toBeVisible();
  await expect(d.getByRole('heading', { name: 'Recevez la brochure.' })).toBeVisible();
  await d.getByRole('button', { name: 'Recevoir la brochure' }).click();
  await expect(d.getByText('Indiquez votre prénom.')).toBeVisible();
  await d.getByLabel('Prénom').fill('Marie');
  await d.getByLabel('Nom', { exact: true }).fill('Dupont');
  await d.getByLabel('Téléphone').fill('06 12 34 56 78');
  await d.getByLabel('E-mail').fill('marie@example.com');
  await d.locator('input[type=checkbox]').check();
  await page.waitForTimeout(2600); // délai anti-robot
  await d.getByRole('button', { name: 'Recevoir la brochure' }).click();
  await expect(d.getByText('Votre brochure est prête.')).toBeVisible();
  await expect(d.getByRole('link', { name: 'Télécharger la brochure' })).toHaveAttribute('href', '/brochure/drone-eclat-brochure.pdf');
});

test('rappel en 15 min : formulaire court et confirmation', async ({ page }) => {
  await page.goto('/contact/#rappel');
  const d = page.locator('dialog.act-dialog');
  await expect(d.getByRole('heading', { name: 'On vous rappelle.' })).toBeVisible();
  await expect(d.getByLabel('E-mail')).toHaveCount(0);
  await d.getByLabel('Prénom').fill('Paul');
  await d.getByLabel('Téléphone').fill('0612345679');
  await d.locator('input[type=checkbox]').check();
  await page.waitForTimeout(2600);
  await d.getByRole('button', { name: 'Me faire rappeler' }).click();
  await expect(d.locator('.act-done')).toBeVisible();
});

test('rendez-vous : jour et créneau obligatoires', async ({ page }) => {
  await page.goto('/');
  await page.locator('#agir [data-action="rdv"]').click();
  const d = page.locator('dialog.act-dialog');
  await d.getByRole('button', { name: 'Demander ce rendez-vous' }).click();
  await expect(d.getByText('Choisissez un jour.')).toBeVisible();
  await expect(d.getByText('Choisissez un créneau.')).toBeVisible();
  await d.locator('.act-days-row button').first().click();
  await d.getByRole('radio', { name: /Matin/ }).click();
  await expect(d.getByText('Choisissez un jour.')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
});

test('API : refuse une demande incomplète, accepte une demande valide', async ({ request }, info) => {
  const headers = { 'x-forwarded-for': `10.0.0.${info.project.name === 'mobile' ? 2 : 1}` }; // limite de débit par adresse
  const bad = await request.post('/api/demande/', { headers, multipart: { kind: 'rappel', firstName: 'A', phone: '12', consent: 'on', _e: '5000' } });
  expect(bad.status()).toBe(422);
  const ok = await request.post('/api/demande/', { headers, multipart: { kind: 'message', firstName: 'Léa', email: 'lea@example.com', message: 'Bonjour, une question sur mon toit.', consent: 'on', _e: '5000' } });
  expect(ok.status()).toBe(200);
  expect((await ok.json()).ok).toBe(true);
  const pdf = await request.get('/brochure/drone-eclat-brochure.pdf');
  expect(pdf.headers()['content-type']).toContain('pdf');
});

test('contact : adresse e-mail et formulaire de message visibles', async ({ page }) => {
  await page.goto('/contact/');
  await expect(page.locator('a.contact-mail-link')).toHaveAttribute('href', /^mailto:/);
  await expect(page.locator('#ecrire').getByLabel('Votre message')).toBeVisible();
});
