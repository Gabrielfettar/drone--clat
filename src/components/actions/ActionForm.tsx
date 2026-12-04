'use client';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { requestSchemas, APPT_TYPES, APPT_SLOTS, apptDays, callbackPromise, type RequestKind } from '@/lib/requests';
import { captureAttribution } from '@/lib/attribution';
import { adsAllowed } from '@/lib/consent';
import { visitPayload } from '@/lib/visit';
import { track } from '@/components/layout/Analytics';
import { metaTrack } from '@/components/layout/MetaPixel';
import { site } from '@/config/site';

type Data = Record<string, string>;
type Status = { s: 'idle' } | { s: 'sending' } | { s: 'error'; msg: string } | { s: 'ok'; sent: boolean; promise?: string; by?: number };

export const ACTION_COPY: Record<RequestKind, { title: string; lede: string; cta: string }> = {
  brochure: { title: 'Recevez la brochure.', lede: 'Méthode, prestations, déroulé d’un chantier. Dans votre boîte mail en quelques secondes.', cta: 'Recevoir la brochure' },
  rappel: { title: 'On vous rappelle.', lede: 'Laissez votre numéro, un pilote vous appelle dans les 15 minutes.', cta: 'Me faire rappeler' },
  rdv: { title: 'Prenez rendez-vous.', lede: 'Visite gratuite sur place ou appel, au créneau qui vous arrange.', cta: 'Demander ce rendez-vous' },
  message: { title: 'Écrivez-nous.', lede: 'Une question, un projet particulier : on vous répond sous 24 h ouvrées.', cta: 'Envoyer le message' },
};

const FIELDS: Record<RequestKind, string[]> = {
  brochure: ['firstName', 'lastName', 'phone', 'email', 'consent'],
  rappel: ['firstName', 'phone', 'consent'],
  rdv: ['apptType', 'apptDate', 'apptSlot', 'firstName', 'lastName', 'phone', 'email', 'postalCode', 'consent'],
  message: ['firstName', 'email', 'phone', 'message', 'consent'],
};
const OPTIONAL = new Set(['phone@message']);

function Countdown({ until }: { until: number }) {
  const [left, setLeft] = useState(() => Math.max(0, until - Date.now()));
  useEffect(() => { const t = window.setInterval(() => setLeft(Math.max(0, until - Date.now())), 1000); return () => window.clearInterval(t); }, [until]);
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
  const p = Math.min(1, left / (site.callback.delayMin * 60000));
  return (
    <div className="act-count" style={{ ['--p' as string]: p }} role="timer" aria-label={`Rappel dans ${m} minutes`}>
      <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" className="act-count-bg" /><circle cx="60" cy="60" r="54" className="act-count-fg" pathLength={1} /></svg>
      <span>{String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}</span>
    </div>
  );
}

export function ActionForm({ kind, onSwitch, autoFocus }: { kind: RequestKind; onSwitch?: (k: RequestKind) => void; autoFocus?: boolean }) {
  const id = useId();
  const [data, setData] = useState<Data>({ apptType: APPT_TYPES[0] });
  const [errors, setErrors] = useState<Data>({});
  const [status, setStatus] = useState<Status>({ s: 'idle' });
  const started = useRef(Date.now());
  const days = useMemo(() => apptDays(), []);
  const [promise, setPromise] = useState<string | null>(null);
  useEffect(() => { if (kind === 'rappel') setPromise(callbackPromise().label); }, [kind]);
  useEffect(() => { setErrors({}); setStatus({ s: 'idle' }); }, [kind]);
  const copy = ACTION_COPY[kind];
  const fields = FIELDS[kind];

  const set = (k: string, v: string) => { setData((d) => ({ ...d, [k]: v })); if (errors[k]) setErrors((e) => { const n = { ...e }; delete n[k]; return n; }); };

  function validate() {
    const schema = requestSchemas[kind];
    const r = schema.safeParse({ ...Object.fromEntries(fields.map((f) => [f, data[f] ?? (f === 'consent' ? undefined : '')])), kind });
    if (r.success) return {};
    const out: Data = {};
    for (const i of r.error.issues) { const k = String(i.path[0]); if (!out[k] && fields.includes(k)) out[k] = i.message; }
    return out;
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) {
      (document.getElementById(`${id}-${Object.keys(errs)[0]}`) as HTMLElement | null)?.focus();
      return;
    }
    setStatus({ s: 'sending' });
    const fd = new FormData();
    fd.append('kind', kind);
    fields.forEach((f) => data[f] && fd.append(f, data[f]));
    Object.entries(captureAttribution()).forEach(([k, v]) => v && fd.append(k, v));
    fd.append('source', window.location.pathname.slice(0, 200));
    fd.append('_e', String(Date.now() - started.current));
    fd.append('website', (e.currentTarget.elements.namedItem('website') as HTMLInputElement | null)?.value ?? '');
    if (adsAllowed()) fd.append('_ads', '1');
    const visit = visitPayload(); // accord « suivi de visite » : ville approximative et parcours
    if (visit) fd.append('_visit', visit);
    try {
      const r = await fetch('/api/demande/', { method: 'POST', body: fd });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) {
        setStatus({ s: 'ok', sent: j.sent === true, promise: j.promise, by: kind === 'rappel' ? Date.now() + site.callback.delayMin * 60000 : undefined });
        track(`cta_${kind}_envoye`);
        metaTrack('Lead', { content_name: kind }, j.ref);
        return;
      }
      if (j.fields) setErrors(j.fields);
      setStatus({ s: 'error', msg: j.error || 'Envoi impossible. Réessayez dans un instant.' });
    } catch {
      setStatus({ s: 'error', msg: 'Connexion interrompue. Vérifiez votre réseau puis réessayez.' });
    }
  }

  if (status.s === 'ok') {
    const open = kind !== 'rappel' || (status.promise ?? '').startsWith('On vous rappelle dans');
    return (
      <div className="act-done" role="status" aria-live="polite">
        {kind === 'rappel' && open && status.by ? <Countdown until={status.by} /> : <span className="act-check" aria-hidden="true"><svg viewBox="0 0 52 52"><path d="M14 27l8 8 16-18" /></svg></span>}
        <h3>{{ brochure: status.sent ? 'C’est dans votre boîte mail.' : 'Votre brochure est prête.', rappel: open ? 'Gardez votre téléphone près de vous.' : 'C’est noté.', rdv: 'Demande de rendez-vous envoyée.', message: 'Message envoyé.' }[kind]}</h3>
        <p>
          {kind === 'brochure' && (status.sent ? `Envoyée à ${data.email}. Pensez à regarder dans les courriers indésirables.` : 'Téléchargez-la ici, et gardez-la sous la main.')}
          {kind === 'rappel' && (status.promise ?? 'Nous vous rappelons très vite.')}
          {kind === 'rdv' && `${data.apptType} · ${days.find((d) => d.iso === data.apptDate)?.label ?? ''} · ${data.apptSlot}. Nous vous appelons pour confirmer.`}
          {kind === 'message' && 'Nous vous répondons sous 24 h ouvrées.'}
        </p>
        <div className="act-done-ctas">
          {kind === 'brochure' && <a className="act-btn act-btn--ghost" href={site.brochure.path} target="_blank" rel="noopener" data-track="brochure_download">Télécharger la brochure</a>}
          {kind !== 'rappel' && onSwitch && <button type="button" className="act-btn" onClick={() => onSwitch('rappel')}>Être rappelé en 15 min</button>}
          {kind === 'rappel' && <Link className="act-btn act-btn--ghost" href="/contact/#etude">Préparer mes photos</Link>}
        </div>
      </div>
    );
  }

  const input = (f: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="act-field">
      <input id={`${id}-${f}`} name={f} placeholder=" " value={data[f] ?? ''} onChange={(e) => set(f, e.target.value)}
        aria-invalid={!!errors[f]} aria-describedby={errors[f] ? `${id}-${f}-e` : undefined} autoFocus={autoFocus && f === fields.find((x) => !x.startsWith('appt'))} {...props} />
      <label htmlFor={`${id}-${f}`}>{label}{OPTIONAL.has(`${f}@${kind}`) && <small> (facultatif)</small>}</label>
      {errors[f] && <p className="act-err" id={`${id}-${f}-e`}>{errors[f]}</p>}
    </div>
  );

  return (
    <form className="act-form" onSubmit={submit} noValidate data-kind={kind}>
      <div className="act-head">
        <h3>{copy.title}</h3>
        <p>{kind === 'rappel' && promise && !promise.startsWith('On vous rappelle dans') ? promise : copy.lede}</p>
      </div>

      {kind === 'rdv' && (
        <>
          <div className="act-seg" role="radiogroup" aria-label="Type de rendez-vous">
            {APPT_TYPES.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={data.apptType === t} onClick={() => set('apptType', t)}>{t}</button>
            ))}
          </div>
          <fieldset className="act-days">
            <legend>Quel jour&nbsp;?</legend>
            <div className="act-days-row" id={`${id}-apptDate`} tabIndex={-1}>
              {days.map((d) => (
                <button key={d.iso} type="button" aria-pressed={data.apptDate === d.iso} aria-label={d.label} onClick={() => set('apptDate', d.iso)}>
                  <small>{d.short.split(' ')[0]}</small><strong>{d.short.split(' ')[1]}</strong>
                </button>
              ))}
            </div>
            {errors.apptDate && <p className="act-err">{errors.apptDate}</p>}
          </fieldset>
          <div className="act-seg act-seg--slots" role="radiogroup" aria-label="Créneau" id={`${id}-apptSlot`} tabIndex={-1}>
            {APPT_SLOTS.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={data.apptSlot === t} onClick={() => set('apptSlot', t)}>{t}</button>
            ))}
          </div>
          {errors.apptSlot && <p className="act-err">{errors.apptSlot}</p>}
        </>
      )}

      <div className="act-grid">
        {fields.includes('firstName') && input('firstName', 'Prénom', { autoComplete: 'given-name' })}
        {fields.includes('lastName') && input('lastName', 'Nom', { autoComplete: 'family-name' })}
        {fields.includes('phone') && input('phone', 'Téléphone', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
        {fields.includes('email') && input('email', 'E-mail', { type: 'email', inputMode: 'email', autoComplete: 'email' })}
        {fields.includes('postalCode') && input('postalCode', 'Code postal du bâtiment', { inputMode: 'numeric', autoComplete: 'postal-code', maxLength: 5 })}
      </div>
      {fields.includes('message') && (
        <div className="act-field act-field--area">
          <textarea id={`${id}-message`} name="message" placeholder=" " rows={4} value={data.message ?? ''} onChange={(e) => set('message', e.target.value)} aria-invalid={!!errors.message} aria-describedby={errors.message ? `${id}-message-e` : undefined} />
          <label htmlFor={`${id}-message`}>Votre message</label>
          {errors.message && <p className="act-err" id={`${id}-message-e`}>{errors.message}</p>}
        </div>
      )}

      <div className="hp" aria-hidden="true"><label>Site web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>

      <label className="act-consent">
        <input type="checkbox" id={`${id}-consent`} checked={data.consent === 'on'} onChange={(e) => set('consent', e.target.checked ? 'on' : '')} aria-invalid={!!errors.consent} />
        <span>J’accepte d’être recontacté par Drone Éclat au sujet de mon projet. <Link href="/confidentialite/">Confidentialité</Link></span>
      </label>
      {errors.consent && <p className="act-err">{errors.consent}</p>}

      {status.s === 'error' && <p className="act-alert" role="alert">{status.msg}</p>}
      <button type="submit" className="act-btn act-btn--block" data-loading={status.s === 'sending'} disabled={status.s === 'sending'} data-track={`cta_${kind}_submit`}>
        <span>{copy.cta}</span>
      </button>
      {kind === 'rappel' && <p className="act-fine">Gratuit, sans engagement.{site.callback.hours ? ` ${site.callback.hours.from} h – ${site.callback.hours.to} h.` : ' 7 jours sur 7.'}</p>}
      {kind === 'message' && site.email.value && <p className="act-fine">Ou directement : <a href={`mailto:${site.email.value}`}>{site.email.value}</a></p>}
    </form>
  );
}
