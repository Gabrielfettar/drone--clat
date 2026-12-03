/**
 * Génère la brochure PDF envoyée par e-mail : public/brochure/drone-eclat-brochure.pdf
 *   node scripts/build-brochure.mjs
 * Mise en page en HTML (brochure/), impression A4 par Chromium (Playwright, déjà installé pour les tests).
 * Règles : uniquement des faits vérifiés (pas de prix, pas d'avis, pas de chiffres inventés) ;
 * toute photo qui n'est pas un chantier Drone Éclat est légendée « illustration » avec son auteur.
 */
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const f = (p) => pathToFileURL(path.join(root, p)).href;
const stock = Object.fromEntries(JSON.parse(await readFile(path.join(root, 'src/content/data/stock.json'), 'utf8')).map((s) => [s.key, s]));
const cities = JSON.parse(await readFile(path.join(root, 'src/content/data/cities.json'), 'utf8')).sort((a, b) => a.distanceKm - b.distanceKm);
const credit = (k) => `${stock[k].author} (${stock[k].licence})`;
const site = 'drone-eclat.fr', email = 'contact@drone-eclat.fr';

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Drone Éclat · Brochure</title>
<style>
@font-face { font-family: Archivo; src: url(${f('src/fonts/archivo-var.woff2')}) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: Instrument; src: url(${f('src/fonts/instrument-sans-var.woff2')}) format('woff2'); font-weight: 400 700; }
@font-face { font-family: Plex; src: url(${f('src/fonts/ibm-plex-mono-latin-500-normal.woff2')}) format('woff2'); font-weight: 500; }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
:root { --ink: #0a1f37; --blue: #0091eb; --sky: #2aa6ff; --mist: #f2f6fa; --muted: #5a6d81; --line: #dbe4ec; }
body { margin: 0; font-family: Instrument, sans-serif; color: var(--ink); font-size: 11pt; line-height: 1.5; }
.page { position: relative; width: 210mm; height: 297mm; overflow: hidden; page-break-after: always; padding: 20mm 18mm; }
.page:last-child { page-break-after: auto; }
h1, h2, h3 { font-family: Archivo, sans-serif; font-stretch: 112%; margin: 0; letter-spacing: -0.02em; line-height: 1.02; }
h2 { font-size: 30pt; font-weight: 700; max-width: 15ch; }
h3 { font-size: 13pt; font-weight: 700; font-stretch: 105%; letter-spacing: -0.01em; }
.k { font-family: Plex, monospace; font-size: 8pt; letter-spacing: 0.12em; text-transform: uppercase; color: var(--blue); }
.muted { color: var(--muted); }
.cred { font-size: 6.5pt; color: rgb(255 255 255 / 0.7); }
.foot { position: absolute; left: 18mm; right: 18mm; bottom: 10mm; display: flex; justify-content: space-between; font-family: Plex, monospace; font-size: 7.5pt; color: var(--muted); border-top: 1px solid var(--line); padding-top: 3mm; }

/* Couverture */
.cover { padding: 0; background: #05090e; color: #fff; }
.cover img.bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 70% 30%; filter: saturate(0.85) brightness(0.8); }
.cover::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgb(5 10 16 / 0.85) 0%, rgb(5 10 16 / 0.1) 35%, rgb(5 10 16 / 0.2) 55%, rgb(10 31 55 / 0.98) 82%); }
.cover-in { position: absolute; inset: 0; z-index: 1; padding: 18mm; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 4mm; }
.brand img { width: 15mm; }
.brand b { font-family: Archivo; font-stretch: 125%; font-weight: 800; font-size: 15pt; line-height: 0.95; letter-spacing: 0.02em; text-transform: uppercase; }
.brand b span { color: var(--sky); display: block; }
.cover h1 { margin-top: auto; font-size: 46pt; font-weight: 750; max-width: 11ch; }
.cover h1 em { font-style: normal; color: var(--sky); }
.cover .base { margin: 7mm 0 0; font-size: 13pt; color: rgb(255 255 255 / 0.85); max-width: 38ch; }
.cover .tags { display: flex; gap: 3mm; margin-top: 9mm; }
.cover .tags span { border: 1px solid rgb(255 255 255 / 0.35); border-radius: 99px; padding: 1.6mm 4mm; font-size: 9pt; }
.cover .cred { margin-top: 8mm; }
.osd { position: absolute; z-index: 1; width: 12mm; height: 12mm; border: 0 solid rgb(255 255 255 / 0.6); }

/* Pages intérieures */
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; }
.lead { font-size: 13pt; line-height: 1.45; max-width: 44ch; margin: 6mm 0 0; }
.photo { position: relative; border-radius: 3mm; overflow: hidden; background: var(--mist); }
.photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo figcaption { position: absolute; left: 0; right: 0; bottom: 0; padding: 6mm 3mm 2mm; font-size: 6.5pt; color: #fff; background: linear-gradient(0deg, rgb(0 0 0 / 0.65), transparent); }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; height: 62mm; margin-top: 9mm; }
.pair .tag { position: absolute; top: 3mm; left: 3mm; background: var(--ink); color: #fff; font-family: Plex; font-size: 7pt; padding: 1mm 2.5mm; border-radius: 1mm; letter-spacing: 0.08em; text-transform: uppercase; }
.pair .after .tag { background: var(--blue); }
.facts { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0; margin-top: 10mm; border-top: 1px solid var(--line); }
.facts div { padding: 5mm 5mm 5mm 0; border-bottom: 1px solid var(--line); }
.facts div:nth-child(even) { padding-left: 5mm; border-left: 1px solid var(--line); }
.facts p { margin: 1.5mm 0 0; color: var(--muted); font-size: 9.5pt; }
table { width: 100%; border-collapse: collapse; margin-top: 8mm; font-size: 9pt; }
th, td { text-align: left; vertical-align: top; padding: 2.6mm 3mm; border-bottom: 1px solid var(--line); }
thead th { font-family: Plex; font-size: 7pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
td.us, th.us { background: #e8f4fd; color: var(--ink); font-weight: 600; }
thead th.us { color: var(--blue); }
td { color: var(--muted); }
.svc { display: grid; gap: 4mm; margin-top: 8mm; }
.svc div { display: grid; grid-template-columns: 34mm 1fr; gap: 5mm; padding: 4mm; border-radius: 3mm; background: var(--mist); align-items: center; }
.svc .photo { height: 26mm; }
.svc p { margin: 1.5mm 0 0; color: var(--muted); font-size: 9.5pt; }
.steps { list-style: none; padding: 0; margin: 10mm 0 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; position: relative; }
.steps::before { content: ''; position: absolute; top: 3mm; left: 0; right: 0; height: 0.6mm; background: linear-gradient(90deg, var(--line), var(--blue)); }
.steps li { position: relative; padding-top: 10mm; }
.steps li::before { content: ''; position: absolute; top: 1.4mm; left: 0; width: 3.6mm; height: 3.6mm; border-radius: 50%; background: var(--blue); box-shadow: 0 0 0 1.4mm #d6ecfb; }
.steps b { font-family: Archivo; font-stretch: 112%; font-weight: 300; font-size: 22pt; color: #b7c6d4; display: block; line-height: 1; margin-bottom: 2mm; }
.steps p { margin: 1.5mm 0 0; color: var(--muted); font-size: 8.8pt; line-height: 1.45; }

/* Dernière page */
.end { background: var(--ink); color: #fff; }
.end .k { color: var(--sky); }
.end .foot { color: rgb(255 255 255 / 0.55); border-color: rgb(255 255 255 / 0.15); }
.map { position: relative; height: 92mm; margin-top: 8mm; border-radius: 3mm; background: radial-gradient(circle at 50% 50%, rgb(42 166 255 / 0.18), transparent 62%), #0d2744; overflow: hidden; }
.map .ring { position: absolute; left: 50%; top: 50%; border: 0.4mm dashed rgb(42 166 255 / 0.55); border-radius: 50%; transform: translate(-50%, -50%); }
.map .dot { position: absolute; font-size: 7pt; color: rgb(255 255 255 / 0.8); white-space: nowrap; transform: translate(-1mm, -1mm); }
.map .dot::before { content: ''; display: inline-block; width: 1.6mm; height: 1.6mm; border-radius: 50%; background: #fff; margin-right: 1mm; vertical-align: middle; }
.map .dot.base { color: var(--sky); font-weight: 700; font-size: 9pt; }
.map .dot.base::before { background: var(--sky); width: 2.6mm; height: 2.6mm; box-shadow: 0 0 0 1.5mm rgb(42 166 255 / 0.3); }
.cta { margin-top: 12mm; display: grid; grid-template-columns: 1.2fr 1fr; gap: 8mm; align-items: end; }
.cta h2 { font-size: 34pt; max-width: 12ch; }
.cta ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3mm; }
.cta li { display: grid; gap: 0.5mm; padding: 4mm 5mm; border-radius: 3mm; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.12); }
.cta li span { font-family: Plex; font-size: 7pt; letter-spacing: 0.1em; text-transform: uppercase; color: var(--sky); }
.cta li b { font-size: 12.5pt; }
.fine { margin-top: 8mm; font-size: 7.5pt; color: rgb(255 255 255 / 0.55); line-height: 1.5; }
</style></head><body>

<section class="page cover">
  <img class="bg" src="${f('brochure/img/e_drone_toiture_commons.jpg')}" alt="">
  <div class="cover-in">
    <div class="brand"><img src="${f('brochure/mark-blanc.svg')}" alt=""><b>Drone<span>Éclat</span></b></div>
    <h1>Votre toit propre. <em>Personne dessus.</em></h1>
    <p class="base">Démoussage, nettoyage et traitement de toitures, façades et bardages par drone. Depuis Compiègne, jusqu’à 200&nbsp;km.</p>
    <div class="tags"><span>Sans échafaudage</span><span>Sans nacelle</span><span>Étude gratuite</span></div>
    <p class="cred">Photo d’illustration · ${credit('e_drone_toiture_commons')}</p>
  </div>
</section>

<section class="page">
  <p class="k">01 · Pourquoi le drone</p>
  <h2 style="margin-top:4mm">Le même nettoyage. Sans monter sur le toit.</h2>
  <p class="lead muted">La mousse garde l’humidité contre les tuiles. L’hiver, cette eau gèle et fait éclater la terre cuite. Le drone nettoie depuis les airs : vos tuiles ne sont pas piétinées, votre jardin reste intact.</p>
  <div class="pair">
    <figure class="photo" style="margin:0"><img src="${f('brochure/img/house-before.jpg')}" alt=""><span class="tag">Avant</span><figcaption>Vue 3D d’illustration</figcaption></figure>
    <figure class="photo after" style="margin:0"><img src="${f('brochure/img/house-after.jpg')}" alt=""><span class="tag">Après</span><figcaption>Vue 3D d’illustration</figcaption></figure>
  </div>
  <div class="facts">
    <div><h3>Personne sur le toit</h3><p>Le drone travaille, vos tuiles ne sont pas piétinées.</p></div>
    <div><h3>Ni échafaudage ni nacelle</h3><p>Un simple balisage au sol pendant l’intervention.</p></div>
    <div><h3>Démarches de vol incluses</h3><p>Autorisations et information du voisinage à notre charge.</p></div>
    <div><h3>Rapport photo</h3><p>Avant / après et conseils d’entretien à la fin du chantier.</p></div>
  </div>
  <table>
    <thead><tr><th></th><th class="us">Drone Éclat</th><th>Échafaudage</th><th>Nacelle</th></tr></thead>
    <tbody>
      <tr><th>Accès au toit</th><td class="us">Par les airs, depuis le sol</td><td>Montage autour de la maison</td><td>Camion dans la rue ou le jardin</td></tr>
      <tr><th>Tuiles piétinées</th><td class="us">Aucune</td><td>Oui</td><td>Possible selon la portée</td></tr>
      <tr><th>Jardin et abords</th><td class="us">Préservés</td><td>Pieds d’échafaudage au sol</td><td>Accès carrossable nécessaire</td></tr>
      <tr><th>Grandes hauteurs</th><td class="us">Adapté</td><td>Long et coûteux</td><td>Limité par la flèche</td></tr>
    </tbody>
  </table>
  <div class="foot"><span>Drone Éclat · Brochure</span><span>${site}</span></div>
</section>

<section class="page">
  <p class="k">02 · Ce que nous nettoyons</p>
  <h2 style="margin-top:4mm">Toitures, façades, bardages.</h2>
  <div class="svc">
    <div><figure class="photo" style="margin:0"><img src="${f('brochure/img/a_toit_moussu_1.jpg')}" alt=""></figure><span><h3>Démoussage de toiture</h3><p>Retrait des mousses, lichens et salissures, suivi d’un traitement adapté à votre couverture, décidé au cas par cas.</p></span></div>
    <div><figure class="photo" style="margin:0"><img src="${f('brochure/img/c_facade_sale_mur.jpg')}" alt=""></figure><span><h3>Nettoyage de façade</h3><p>Rinçage des murs en hauteur, pression adaptée au revêtement, menuiseries fermées.</p></span></div>
    <div><figure class="photo" style="margin:0"><img src="${f('brochure/img/f_toit_industriel.jpg')}" alt=""></figure><span><h3>Bardages, hangars, bâtiments pro</h3><p>Grandes surfaces, copropriétés, bâtiments agricoles : chantier découpé en secteurs, sans arrêter votre activité.</p></span></div>
  </div>
  <p class="k" style="margin-top:12mm">03 · Comment ça se passe</p>
  <ol class="steps">
    <li><b>01</b><h3>Étude</h3><p>Vous envoyez photos et adresse. Nous vérifions matériau, pente, état, abords et espace aérien.</p></li>
    <li><b>02</b><h3>Préparation</h3><p>Démarches de vol, notification en préfecture si exigée, information du voisinage.</p></li>
    <li><b>03</b><h3>Nettoyage</h3><p>Passes de haut en bas, bande par bande, pour évacuer les salissures.</p></li>
    <li><b>04</b><h3>Contrôle</h3><p>Vérification par caméra, photos avant / après, conseils d’entretien.</p></li>
  </ol>
  <p class="muted" style="font-size:7pt;margin-top:10mm">Photos d’illustration : ${credit('a_toit_moussu_1')} · ${credit('c_facade_sale_mur')} · ${credit('f_toit_industriel')}.</p>
  <div class="foot"><span>Drone Éclat · Brochure</span><span>${site}</span></div>
</section>

<section class="page end">
  <p class="k">04 · Où nous intervenons</p>
  <h2 style="margin-top:4mm;max-width:18ch">Depuis Compiègne, jusqu’à 200&nbsp;km.</h2>
  <div class="map">
    <span class="ring" style="width:45mm;height:45mm"></span>
    <span class="ring" style="width:90mm;height:90mm"></span>
    ${(() => {
      const base = cities.find((c) => c.distanceKm === 0);
      const sy = 25, sx = sy * Math.cos((base.lat * Math.PI) / 180); // mm par degré (projection locale)
      return cities.map((c) => {
        const x = 87 + (c.lon - base.lon) * sx, y = 46 - (c.lat - base.lat) * sy;
        return `<span class="dot${c.distanceKm === 0 ? ' base' : ''}" style="left:${x.toFixed(1)}mm;top:${y.toFixed(1)}mm">${c.name}</span>`;
      }).join('');
    })()}
  </div>
  <div class="cta">
    <h2>Votre étude est gratuite.</h2>
    <ul>
      <li><span>Envoyez 3 photos de votre toit</span><b>${email}</b></li>
      <li><span>Rappel en 15 minutes · brochure · rendez-vous</span><b>${site}/contact</b></li>
    </ul>
  </div>
  <p class="fine">Devis détaillé sous 48 h ouvrées après réception des photos, sans engagement. Le prix dépend de la surface, du matériau, de la pente et de l’accès : il est établi pour chaque toiture. TVA à 10 % possible sur l’entretien d’un logement de plus de deux ans, sous conditions. Le traitement anti-mousse éventuel est choisi au cas par cas, selon le produit et la réglementation.</p>
  <div class="foot"><span>Drone Éclat · Nettoyage · Démoussage · Traitement</span><span>${site}</span></div>
</section>
</body></html>`;

await mkdir(path.join(root, 'public/brochure'), { recursive: true });
const tmp = path.join(root, 'brochure/brochure.html');
await writeFile(tmp, html);
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
await page.goto(pathToFileURL(tmp).href, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const out = path.join(root, 'public/brochure/drone-eclat-brochure.pdf');
await page.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true });
if (process.argv.includes('--png')) {
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.screenshot({ path: path.join(root, 'brochure/apercu.png'), fullPage: true });
}
await browser.close();
// Le CRM envoie la brochure depuis sa boîte mail intégrée : il garde sa propre copie (service séparé).
await mkdir(path.join(root, 'crm/public/brochure'), { recursive: true });
await copyFile(out, path.join(root, 'crm/public/brochure/drone-eclat-brochure.pdf'));
console.log(`Brochure : ${path.relative(root, out)} (+ copie pour le CRM)`);
