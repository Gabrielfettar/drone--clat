'use client';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BUILDINGS, SERVICES, MATERIALS, HEIGHTS, CONDITIONS, ACCESS, ACCEPTED, MAX_FILES, MAX_FILE_MB,
  leadSchema, preliminaryNotes, type Lead,
} from '@/lib/lead';
import { track } from '@/components/layout/Analytics';
import { captureAttribution } from '@/lib/attribution';
import { metaTrack } from '@/components/layout/MetaPixel';
import { adsAllowed } from '@/lib/consent';
import { visitPayload } from '@/lib/visit';

type Data = Record<string, string>;
type Errors = Record<string, string>;

const STEPS = [
  { key: 'project', title: 'Votre projet', fields: ['building', 'service', 'address', 'postalCode', 'city'] },
  { key: 'photos', title: 'Photos et précisions', fields: ['surface', 'material', 'height', 'condition', 'access', 'message'] },
  { key: 'contact', title: 'Où vous envoyer l’étude ?', fields: ['name', 'phone', 'email'] },
  { key: 'recap', title: 'Vérifiez et envoyez', fields: ['consent'] },
] as const;

/** Brouillon : les réponses (jamais les photos) sont gardées dans l'onglet le temps de la visite, pour ne rien perdre en cas de rechargement. */
const DRAFT_KEY = 'de-devis-brouillon';
const DRAFT_FIELDS = ['building', 'service', 'address', 'postalCode', 'city', 'surface', 'material', 'height', 'condition', 'access', 'message', 'name', 'phone', 'email'];
function readDraft(): { data: Data; step: number } | null {
  try { const j = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null'); return j && typeof j.data === 'object' ? { data: j.data, step: Number(j.step) || 0 } : null; } catch { return null; }
}
function writeDraft(data: Data, step: number) {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ step, data: Object.fromEntries(DRAFT_FIELDS.filter((k) => data[k]).map((k) => [k, data[k]])) })); } catch { /* stockage indisponible : on continue sans brouillon */ }
}
function clearDraft() { try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* rien à faire */ } }

const serviceFromSlug: Record<string, (typeof SERVICES)[number]> = {
  'demoussage-toiture-drone': 'Démoussage / traitement de toiture',
  'nettoyage-facade-drone': 'Nettoyage de façade',
  'nettoyage-bardage-drone': 'Entretien de bardage',
};

/** Réduit une photo à 2000 px de côté (JPEG) avant envoi : plus rapide sur mobile. HEIC et échecs : fichier d'origine. */
async function shrink(f: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 900 * 1024) return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch { return f; }
}

function Choices({ name, options, value, onChange, error }: { name: string; options: readonly string[]; value?: string; onChange: (v: string) => void; error?: string }) {
  return (
    <div className="choices" role="radiogroup" aria-invalid={!!error}>
      {options.map((o) => (
        <label key={o} className="choice">
          <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} />
          <span>{o}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * Demande d'étude en 4 étapes courtes (projet, photos facultatives, coordonnées, récapitulatif), sans jamais afficher de prix.
 * Brouillon gardé dans l'onglet, origine de la visite jointe à l'envoi, événements de mesure à chaque étape.
 * Envoi réel vers /api/devis (multipart, photos comprises).
 */
export function Estimator() {
  const id = useId();
  const [step, setStep] = useState(0);
  const [data, setData] = useState<Data>({});
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<{ s: 'idle' | 'sending' | 'ok' | 'error'; msg?: string; ref?: string; ack?: boolean }>({ s: 'idle' });
  const started = useRef(Date.now());
  const head = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const [restored, setRestored] = useState(false);
  const hydrated = useRef(false);
  const progress = useRef({ started: false, done: false, step: 0 });

  // Préremplissage depuis l'URL (?service=…&cp=…), utilisé par les CTA contextuels.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const s = q.get('service'), cp = q.get('cp'), b = q.get('batiment');
    const buildingFromParam: Record<string, (typeof BUILDINGS)[number]> = { pro: 'Bâtiment professionnel', agricole: 'Bâtiment agricole', immeuble: 'Immeuble', maison: 'Maison individuelle', patrimoine: 'Monument / bâtiment patrimonial' };
    const ville = q.get('ville');
    const draft = readDraft();
    if (draft && Object.keys(draft.data).length) { setRestored(true); setStep(Math.min(Math.max(draft.step, 0), 2)); progress.current.started = true; }
    hydrated.current = true;
    setData((d) => ({ ...d, ...(draft?.data ?? {}), ...(s && serviceFromSlug[s] ? { service: serviceFromSlug[s] } : {}), ...(cp && /^\d{5}$/.test(cp) ? { postalCode: cp } : {}), ...(b && buildingFromParam[b] ? { building: buildingFromParam[b] } : {}), ...(ville ? { city: ville.slice(0, 80) } : {}), source: (document.referrer && new URL(document.referrer).origin === location.origin ? new URL(document.referrer).pathname : location.pathname + location.search).slice(0, 200) }));
  }, []);

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    head.current?.focus();
  }, [step]);

  // Sauvegarde du brouillon à chaque changement, une fois le brouillon précédent relu.
  useEffect(() => { if (hydrated.current && status.s !== 'ok') writeDraft(data, step); progress.current.step = step; }, [data, step, status.s]);

  // Abandon : une seule mesure, au départ de la page, si le parcours a été commencé sans être envoyé.
  useEffect(() => {
    const leave = () => { const p = progress.current; if (p.started && !p.done) { p.done = true; track('devis_abandon', { etape: STEPS[p.step].key }); } };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  function restart() { clearDraft(); setData((d) => ({ source: d.source ?? '' })); setFiles([]); setErrors({}); setStep(0); setRestored(false); }

  const set = (k: string, v: string) => { setData((d) => ({ ...d, [k]: v })); setErrors((e) => { const n = { ...e }; delete n[k]; return n; }); };

  function validate(fields: readonly string[]) {
    const shape = leadSchema.shape as Record<string, import('zod').ZodTypeAny>;
    const errs: Errors = {};
    for (const f of fields) {
      const r = shape[f].safeParse(data[f] === undefined ? (f === 'consent' ? undefined : '') : data[f]);
      const optional = !['building', 'service', 'address', 'postalCode', 'city', 'name', 'phone', 'email', 'consent'].includes(f);
      if (f === 'address' && (data.address ?? '').trim().length < 4) errs[f] = 'Indiquez le numéro et la rue.';
      else if (!r.success && !(optional && (data[f] === undefined || data[f] === ''))) errs[f] = r.error.issues[0].message;
    }
    setErrors(errs);
    return errs;
  }

  function next() {
    if (Object.keys(validate(STEPS[step].fields)).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.est [aria-invalid="true"]')?.focus());
      return;
    }
    if (step === 0) track('devis_start');
    progress.current.started = true;
    track('devis_etape', { etape: STEPS[step].key });
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list);
    const errs: string[] = [];
    const ok = incoming.filter((f) => {
      if (!ACCEPTED.includes(f.type) && !/\.(heic|heif)$/i.test(f.name)) { errs.push(`${f.name} : format non accepté.`); return false; }
      if (f.size > MAX_FILE_MB * 1024 * 1024) { errs.push(`${f.name} : plus de ${MAX_FILE_MB} Mo.`); return false; }
      return true;
    });
    const merged = [...files, ...ok].slice(0, MAX_FILES);
    if (files.length + ok.length > MAX_FILES) errs.push(`${MAX_FILES} photos maximum.`);
    setFiles(merged);
    setErrors((e) => ({ ...e, photos: errs.join(' ') }));
  }

  async function submit() {
    const all = STEPS.flatMap((s) => s.fields);
    const errs = validate(all);
    if (Object.keys(errs).length) { const bad = STEPS.findIndex((s) => s.fields.some((f) => errs[f])); if (bad >= 0) setStep(bad); return; }
    setStatus({ s: 'sending' });
    const fd = new FormData();
    Object.entries(data).forEach(([k, v]) => v !== '' && fd.append(k, v));
    Object.entries(captureAttribution()).forEach(([k, v]) => v && fd.append(k, v));
    for (const f of files) fd.append('photos', await shrink(f));
    fd.append('_e', String(Date.now() - started.current));
    if (adsAllowed()) fd.append('_ads', '1'); // accord cookies publicitaires : autorise l'envoi de la conversion à Meta
    const visit = visitPayload(); // accord « suivi de visite » : ville approximative et parcours
    if (visit) fd.append('_visit', visit);
    fd.append('website', (document.getElementById(`${id}-website`) as HTMLInputElement | null)?.value ?? '');
    try {
      const r = await fetch('/api/devis', { method: 'POST', body: fd });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { progress.current.done = true; clearDraft(); setStatus({ s: 'ok', ref: j.ref, ack: j.ack === true }); track('devis_submit', { service: data.service ?? '' }); metaTrack('Lead', { content_name: data.service ?? 'devis' }, j.ref); head.current?.focus(); return; }
      if (j.fields) setErrors(j.fields);
      setStatus({ s: 'error', msg: j.error || 'Envoi impossible. Réessayez dans un instant.' });
    } catch {
      setStatus({ s: 'error', msg: 'Connexion interrompue. Vérifiez votre réseau puis réessayez.' });
    }
  }

  const notes = useMemo(() => preliminaryNotes({ ...(data as Partial<Lead>), surface: data.surface ? Number(data.surface) : undefined }), [data]);
  const previews = useMemo(() => files.map((f) => ({ f, url: URL.createObjectURL(f) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  if (status.s === 'ok') {
    return (
      <div className="est est--done" aria-live="polite">
        <div className="est-check" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M10 21l7 7 14-15" /></svg></div>
        <h2 ref={head} tabIndex={-1} className="h-2">Demande bien reçue.</h2>
        <p className="lede">Votre référence : <strong className="mono">{status.ref}</strong>.{status.ack ? ' Un e-mail récapitulatif vient de vous être envoyé.' : ''} Nous étudions vos informations et revenons vers vous sous 48 h ouvrées, par téléphone ou par e-mail.</p>
        <ul className="ticks">
          <li>Vos photos et coordonnées ne servent qu’à préparer l’étude.</li>
          <li>Aucun engagement : le devis est gratuit.</li>
        </ul>
        <Link className="link-arrow" href="/#preparer">Préparer l’intervention <span aria-hidden="true">→</span></Link>
      </div>
    );
  }

  const cur = STEPS[step];
  const pct = Math.round(((step + 1) / STEPS.length) * 100);
  const err = (k: string) => errors[k] ? <p className="field-error" id={`${id}-${k}-e`} role="alert">{errors[k]}</p> : null;
  const inputProps = (k: string) => ({
    id: `${id}-${k}`, name: k, value: data[k] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value),
    'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `${id}-${k}-e` : undefined,
  });

  return (
    <form className="est" onSubmit={(e) => { e.preventDefault(); if (step < STEPS.length - 1) next(); else submit(); }} noValidate>
      <div className="est-top">
        <ol className="est-steps" aria-label="Étapes">
          {STEPS.map((s, k) => (
            <li key={s.key} data-state={k < step ? 'done' : k === step ? 'current' : 'todo'} aria-current={k === step ? 'step' : undefined}>
              <span className="sr-only">Étape {k + 1} : </span><span aria-hidden="true">{k + 1}</span> <span className="est-step-label">{s.title}</span>
            </li>
          ))}
        </ol>
        <div className="est-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
        <p className="mono est-count">Étape {step + 1} sur {STEPS.length}</p>
      </div>

      <h2 ref={head} tabIndex={-1} className="h-3 est-title">{cur.title}</h2>
      {restored && <p className="notice est-restored">Nous avons retrouvé vos réponses. <button type="button" className="link-btn" onClick={restart}>Tout effacer et recommencer</button></p>}

      {/* champ piège anti-robots, invisible pour les humains */}
      <div aria-hidden="true" className="hp"><label htmlFor={`${id}-website`}>Site web</label><input id={`${id}-website`} name="website" tabIndex={-1} autoComplete="off" /></div>

      <div className="est-body" key={cur.key}>
        {cur.key === 'project' && (
          <div className="est-stack">
            <fieldset className="est-fs">
              <legend>Type de bâtiment</legend>
              <Choices name="building" options={BUILDINGS} value={data.building} onChange={(v) => set('building', v)} error={errors.building} />{err('building')}
            </fieldset>
            <fieldset className="est-fs">
              <legend>Intervention souhaitée</legend>
              <Choices name="service" options={SERVICES} value={data.service} onChange={(v) => set('service', v)} error={errors.service} />{err('service')}
            </fieldset>
            <div className="field"><label htmlFor={`${id}-address`}>Adresse du bâtiment</label><input className="input" autoComplete="street-address" placeholder="Numéro et rue" {...inputProps('address')} /><p className="hint" id={`${id}-address-h`}>Pour mesurer votre toiture sur la vue aérienne, sans déplacement.</p>{err('address')}</div>
            <div className="est-grid">
              <div className="field"><label htmlFor={`${id}-postalCode`}>Code postal</label><input className="input" inputMode="numeric" maxLength={5} autoComplete="postal-code" {...inputProps('postalCode')} />{err('postalCode')}</div>
              <div className="field"><label htmlFor={`${id}-city`}>Commune</label><input className="input" autoComplete="address-level2" {...inputProps('city')} />{err('city')}</div>
            </div>
          </div>
        )}
        {cur.key === 'photos' && (
          <div className="est-stack">
            <div className="est-photos">
              <label className="drop" htmlFor={`${id}-photos`}
                onDragOver={(e) => { e.preventDefault(); e.currentTarget.dataset.over = 'true'; }}
                onDragLeave={(e) => { e.currentTarget.dataset.over = 'false'; }}
                onDrop={(e) => { e.preventDefault(); e.currentTarget.dataset.over = 'false'; addFiles(e.dataTransfer.files); }}>
                <input id={`${id}-photos`} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} aria-describedby={`${id}-photos-h`} />
                <strong>Ajouter des photos</strong>
                <span id={`${id}-photos-h`} className="hint">Facultatif. Jusqu’à {MAX_FILES} photos : une vue d’ensemble depuis la rue suffit souvent.</span>
              </label>
              {errors.photos && <p className="field-error" role="alert">{errors.photos}</p>}
              {!!previews.length && (
                <ul className="thumbs">
                  {previews.map((p, k) => (
                    <li key={p.url}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={`Photo ${k + 1} : ${p.f.name}`} />
                      <button type="button" onClick={() => setFiles((f) => f.filter((_, i) => i !== k))} aria-label={`Retirer la photo ${k + 1}`}>×</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="field"><label htmlFor={`${id}-message`}>Un mot sur votre projet <span className="muted">(facultatif)</span></label><textarea className="textarea" rows={3} placeholder="Délai souhaité, accès, questions…" {...inputProps('message')} />{err('message')}</div>
            <details className="est-more">
              <summary>Préciser la surface, le matériau, la hauteur <span className="muted">(facultatif)</span></summary>
              <div className="est-grid">
                <div className="field">
                  <label htmlFor={`${id}-surface`}>Surface approximative (m²)</label>
                  <input className="input" inputMode="numeric" placeholder="ex. 120" {...inputProps('surface')} />
                  {err('surface')}
                </div>
                {([['material', 'Matériau', MATERIALS], ['height', 'Hauteur du bâtiment', HEIGHTS], ['condition', 'État général', CONDITIONS], ['access', 'Accessibilité', ACCESS]] as const).map(([k, label, opts]) => (
                  <div className="field" key={k}>
                    <label htmlFor={`${id}-${k}`}>{label}</label>
                    <select className="select" {...inputProps(k)}>
                      <option value="">Choisir…</option>
                      {opts.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}
        {cur.key === 'contact' && (
          <div className="est-stack">
            <div className="est-grid">
              <div className="field"><label htmlFor={`${id}-name`}>Nom</label><input className="input" autoComplete="name" {...inputProps('name')} />{err('name')}</div>
              <div className="field"><label htmlFor={`${id}-phone`}>Téléphone</label><input className="input" type="tel" autoComplete="tel" {...inputProps('phone')} />{err('phone')}</div>
              <div className="field est-full"><label htmlFor={`${id}-email`}>E-mail</label><input className="input" type="email" autoComplete="email" {...inputProps('email')} />{err('email')}</div>
            </div>
            <p className="hint">Vos coordonnées servent uniquement à traiter votre demande.</p>
          </div>
        )}
        {cur.key === 'recap' && (
          <div className="est-stack">
            <dl className="recap">
              {([
                ['Intervention', data.service, 0], ['Bâtiment', data.building, 0], ['Adresse', [data.address, data.postalCode, data.city].filter(Boolean).join(' '), 0],
                ['Surface estimée', data.surface ? `${data.surface} m²` : '', 1], ['Matériau', data.material, 1], ['Hauteur', data.height, 1], ['État', data.condition, 1], ['Accès', data.access, 1],
                ['Photos', files.length ? `${files.length} photo${files.length > 1 ? 's' : ''}` : 'Aucune (facultatif)', 1], ['Message', data.message, 1],
                ['Nom', data.name, 2], ['Téléphone', data.phone, 2], ['E-mail', data.email, 2],
              ] as const).filter(([, v]) => v).map(([k, v, st]) => (
                <div key={k} className="recap-row">
                  <dt>{k}</dt>
                  <dd><span>{v}</span> <button type="button" className="link-btn" onClick={() => setStep(st)} aria-label={`Modifier : ${k}`}>Modifier</button></dd>
                </div>
              ))}
            </dl>
            <div className="diag">
              <p className="mono diag-label">Diagnostic préliminaire</p>
              <ul className="dashes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
              <p className="hint">Étude et devis gratuits, sans engagement. Réponse sous 48 h ouvrées.</p>
            </div>
            <div className="field">
              <label className="consent">
                <input type="checkbox" checked={data.consent === 'on'} onChange={(e) => set('consent', e.target.checked ? 'on' : '')} aria-invalid={!!errors.consent} aria-describedby={errors.consent ? `${id}-consent-e` : undefined} />
                <span>J’accepte que Drone Éclat utilise ces informations pour étudier ma demande et me recontacter. <Link href="/confidentialite/">Politique de confidentialité</Link></span>
              </label>
              {err('consent')}
            </div>
          </div>
        )}
      </div>

      {status.s === 'error' && <p className="notice notice--error" role="alert">{status.msg}</p>}

      <div className="est-nav">
        {step > 0 && <button type="button" className="btn btn--ghost" onClick={() => setStep((s) => s - 1)}>Retour</button>}
        {step < STEPS.length - 1
          ? <button type="submit" className="btn">{cur.key === 'photos' && !files.length ? 'Continuer sans photo' : 'Continuer'} <span className="btn-arrow" aria-hidden="true">→</span></button>
          : <button type="submit" className="btn" data-loading={status.s === 'sending'} disabled={status.s === 'sending'}>Recevoir mon étude gratuite <span className="btn-arrow" aria-hidden="true">→</span></button>}
      </div>
    </form>
  );
}
