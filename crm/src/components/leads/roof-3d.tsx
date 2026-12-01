"use client";

import * as React from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import { orientedBox, toLocal, type LngLat } from "@/lib/roof-geometry";

/**
 * Maquette 3D simplifiée du toit : chaque bâtiment compté devient un volume rectangulaire
 * (rectangle englobant du contour IGN) avec un toit à deux pans à la pente retenue.
 * Rendu SVG (sans librairie 3D), tournable à la souris, au doigt ou aux boutons.
 */

export type Part3D = { id: string; ring: LngLat[]; pitch: number; roofM2: number; heightM: number | null };
type V3 = [number, number, number];
type Face = { pts: V3[]; kind: "wall" | "roof" | "gable" | "flat"; label?: string; partId: string };

const TILT = (32 * Math.PI) / 180;
const LIGHT: V3 = norm([-0.45, -0.55, 0.7]);

function norm(v: V3): V3 { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function buildFaces(parts: Part3D[], origin: { lat: number; lng: number }) {
  const faces: Face[] = [];
  const dims: { partId: string; length: number; width: number; pitch: number; g: V3[]; ridgeEnd: V3 }[] = [];
  for (const p of parts) {
    const box = orientedBox(toLocal(p.ring, origin));
    if (!box.length) continue;
    const L = box.length, W = box.width;
    const H = Math.min(Math.max(p.heightM ?? 5.5, 2.5), 15);
    const rise = p.pitch > 0 ? (W / 2) * Math.tan((p.pitch * Math.PI) / 180) : 0;
    const d: [number, number] = [Math.cos(box.angle), Math.sin(box.angle)];
    const n: [number, number] = [-d[1], d[0]];
    const at = (u: number, v: number, z: number): V3 => [box.cx + d[0] * u + n[0] * v, box.cy + d[1] * u + n[1] * v, z];
    const g = [at(L / 2, W / 2, 0), at(-L / 2, W / 2, 0), at(-L / 2, -W / 2, 0), at(L / 2, -W / 2, 0)];
    const e = g.map(([x, y]) => [x, y, H] as V3);
    for (let i = 0; i < 4; i++) faces.push({ pts: [g[i], g[(i + 1) % 4], e[(i + 1) % 4], e[i]], kind: "wall", partId: p.id });
    const perPan = Math.round(p.roofM2 / 2);
    if (rise > 0) {
      const r1 = at(L / 2, 0, H + rise), r2 = at(-L / 2, 0, H + rise);
      faces.push({ pts: [e[0], e[1], r2, r1], kind: "roof", label: `${perPan} m²`, partId: p.id });
      faces.push({ pts: [e[2], e[3], r1, r2], kind: "roof", label: `${perPan} m²`, partId: p.id });
      faces.push({ pts: [e[3], e[0], r1], kind: "gable", partId: p.id });
      faces.push({ pts: [e[1], e[2], r2], kind: "gable", partId: p.id });
      dims.push({ partId: p.id, length: L, width: W, pitch: p.pitch, g, ridgeEnd: r1 });
    } else {
      faces.push({ pts: [e[0], e[1], e[2], e[3]], kind: "flat", label: `${Math.round(p.roofM2)} m²`, partId: p.id });
      dims.push({ partId: p.id, length: L, width: W, pitch: 0, g, ridgeEnd: e[0] });
    }
  }
  return { faces, dims };
}

export function Roof3D({ parts, origin }: { parts: Part3D[]; origin: { lat: number; lng: number } }) {
  const [yaw, setYaw] = React.useState(-35);
  const drag = React.useRef<{ x: number; yaw: number } | null>(null);
  const { faces, dims } = React.useMemo(() => buildFaces(parts, origin), [parts, origin]);
  if (!faces.length) return null;

  const th = (yaw * Math.PI) / 180;
  const rot = ([x, y, z]: V3): V3 => [x * Math.cos(th) - y * Math.sin(th), x * Math.sin(th) + y * Math.cos(th), z];
  const view: V3 = [0, Math.cos(TILT), -Math.sin(TILT)]; // regard vers +y, en plongée
  const proj = (p: V3) => { const [x, y, z] = rot(p); return [x, -z * Math.cos(TILT) - y * Math.sin(TILT)] as [number, number]; };
  const depth = (p: V3) => dot(rot(p), view);

  // Centre de chaque bâtiment, pour orienter les normales vers l'extérieur.
  const centers = new Map<string, V3>();
  for (const f of faces) {
    const c = centers.get(f.partId) ?? [0, 0, 0];
    const k = f.pts.length;
    centers.set(f.partId, [c[0] + f.pts.reduce((s, p) => s + p[0], 0) / k, c[1] + f.pts.reduce((s, p) => s + p[1], 0) / k, c[2] + f.pts.reduce((s, p) => s + p[2], 0) / k]);
  }
  const counts = new Map<string, number>();
  faces.forEach((f) => counts.set(f.partId, (counts.get(f.partId) ?? 0) + 1));

  const drawn = faces.map((f) => {
    const mid = f.pts.reduce<V3>((m, p) => [m[0] + p[0] / f.pts.length, m[1] + p[1] / f.pts.length, m[2] + p[2] / f.pts.length], [0, 0, 0]);
    let nrm = norm(cross(sub(f.pts[1], f.pts[0]), sub(f.pts[2], f.pts[0])));
    const c = centers.get(f.partId)!, k = counts.get(f.partId)!;
    if (dot(nrm, sub(mid, [c[0] / k, c[1] / k, c[2] / k])) < 0) nrm = [-nrm[0], -nrm[1], -nrm[2]];
    const visible = dot(rot(nrm), view) < 0.02;
    const light = 0.55 + 0.45 * Math.max(0, dot(nrm, LIGHT));
    return { f, mid, visible, light, z: depth(mid) };
  }).filter((d) => d.visible).sort((a, b) => b.z - a.z);

  // Cadrage automatique
  const all = faces.flatMap((f) => f.pts.map(proj));
  const minX = Math.min(...all.map((p) => p[0])), maxX = Math.max(...all.map((p) => p[0]));
  const minY = Math.min(...all.map((p) => p[1])), maxY = Math.max(...all.map((p) => p[1]));
  const W = 640, H = 380, pad = 56;
  const s = Math.min((W - 2 * pad) / (maxX - minX || 1), (H - 2 * pad) / (maxY - minY || 1));
  const tx = (W - (maxX - minX) * s) / 2 - minX * s, ty = (H - (maxY - minY) * s) / 2 - minY * s;
  const P = (p: V3) => { const [x, y] = proj(p); return [x * s + tx, y * s + ty] as [number, number]; };
  const pts = (f: Face) => f.pts.map((p) => P(p).map((v) => v.toFixed(1)).join(",")).join(" ");
  const shade = (hex: [number, number, number], l: number) => `rgb(${hex.map((c) => Math.round(c * l)).join(",")})`;
  const COLORS = { roof: [190, 92, 64], gable: [236, 229, 214], wall: [236, 229, 214], flat: [148, 163, 184] } as const;

  const main = dims[0];
  const label = (a: V3, b: V3, text: string, dy = 18) => {
    const [x1, y1] = P(a), [x2, y2] = P(b);
    return <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 + dy} textAnchor="middle" className="fill-navy-700 text-[13px] font-semibold" style={{ paintOrder: "stroke" }} stroke="white" strokeWidth={4}>{text}</text>;
  };

  return (
    <figure className="overflow-hidden rounded-lg border bg-gradient-to-b from-sky-50 to-white">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full cursor-grab touch-none select-none active:cursor-grabbing" role="img"
        aria-label={`Maquette 3D du toit, ${parts.length} bâtiment${parts.length > 1 ? "s" : ""}`}
        onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, yaw }; }}
        onPointerMove={(e) => { if (drag.current) setYaw(drag.current.yaw + (e.clientX - drag.current.x) * 0.5); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <ellipse cx={W / 2} cy={H - pad / 2} rx={W / 3} ry={14} fill="rgba(15,23,42,0.07)" />
        {drawn.map(({ f, light, mid }, i) => (
          <g key={i}>
            <polygon points={pts(f)} fill={shade(COLORS[f.kind] as unknown as [number, number, number], light)} stroke="rgba(15,23,42,0.35)" strokeWidth={1} strokeLinejoin="round" />
            {(f.kind === "roof" || f.kind === "flat") && Array.from({ length: 5 }, (_, k) => {
              if (f.kind === "flat") return null;
              const t = (k + 1) / 6; const [a, b, c, d] = f.pts; // lignes de tuiles parallèles au faîtage
              const p1 = P([a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t, a[2] + (d[2] - a[2]) * t]);
              const p2 = P([b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t, b[2] + (c[2] - b[2]) * t]);
              return <line key={k} x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke="rgba(0,0,0,0.13)" strokeWidth={1} />;
            })}
            {f.label && (() => { const [x, y] = P(mid); return (
              <g>
                <rect x={x - 32} y={y - 12} width={64} height={22} rx={11} fill="rgba(255,255,255,0.92)" />
                <text x={x} y={y + 4} textAnchor="middle" className="fill-navy-900 text-[12px] font-semibold tabular-nums">{f.label}</text>
              </g>
            ); })()}
          </g>
        ))}
        {main && (() => {
          // Cotes sur les arêtes au sol les plus proches de l'observateur (toujours visibles).
          const g = main.g, mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0];
          const near = (e: [V3, V3][]) => e.sort((x, y) => depth(mid(...x)) - depth(mid(...y)))[0];
          const lEdge = near([[g[2], g[3]], [g[1], g[0]]]), wEdge = near([[g[3], g[0]], [g[2], g[1]]]);
          return <>{label(lEdge[0], lEdge[1], `${main.length.toFixed(1).replace(".", ",")} m`)}{label(wEdge[0], wEdge[1], `${main.width.toFixed(1).replace(".", ",")} m`)}</>;
        })()}
        {main && main.pitch > 0 && (() => { const [x, y] = P(main.ridgeEnd); return (
          <g><rect x={x + 10} y={y - 26} width={92} height={22} rx={11} fill="#0B2545" /><text x={x + 56} y={y - 11} textAnchor="middle" className="fill-white text-[12px] font-semibold">pente {main.pitch}°</text></g>
        ); })()}
      </svg>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t bg-white px-3 py-2 text-[11px] text-muted-foreground">
        <span>Maquette simplifiée (rectangle englobant, toit à deux pans). Faites glisser pour tourner.</span>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => setYaw((y) => y - 45)} className="rounded-md border p-1 hover:bg-muted" aria-label="Tourner à gauche"><RotateCcw className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => setYaw((y) => y + 45)} className="rounded-md border p-1 hover:bg-muted" aria-label="Tourner à droite"><RotateCw className="h-3.5 w-3.5" /></button>
        </span>
      </figcaption>
    </figure>
  );
}
