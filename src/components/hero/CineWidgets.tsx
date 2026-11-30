'use client';
import { useEffect, useRef, useState } from 'react';

/** Compteur d'enregistrement du cadre de visée (00:00:00), figé si le visiteur limite les animations. */
export function RecTimer() {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = performance.now();
    const id = window.setInterval(() => setT(Math.floor((performance.now() - start) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);
  const pad = (n: number) => String(n).padStart(2, '0');
  return <span className="osd-time">{`${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`}</span>;
}

/**
 * Ligne de vol de la méthode : elle se remplit au fil du défilement et allume chaque étape atteinte.
 * Sans JavaScript (ou animations réduites), toutes les étapes restent lisibles et allumées.
 */
export function FlightPath({ steps }: { steps: { title: string; text: string }[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const [p, setP] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      // 0 quand le haut de la liste entre aux 3/4 de l'écran, 1 quand son bas atteint le milieu.
      const total = r.height + vh * 0.25;
      setP(Math.min(1, Math.max(0, (vh * 0.75 - r.top) / total)));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, []);
  const n = steps.length;
  return (
    <ol ref={ref} className="cine-steps" style={{ ['--p' as string]: p }}>
      {steps.map((s, i) => (
        <li key={s.title} data-on={p >= (n === 1 ? 0 : i / (n - 1)) - 0.02 || undefined}>
          <span className="step-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
          <h3>{s.title}</h3>
          <p>{s.text}</p>
        </li>
      ))}
    </ol>
  );
}
