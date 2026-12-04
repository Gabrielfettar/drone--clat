import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { isIP } from 'node:net';

/**
 * Ville approximative d'un visiteur d'après son adresse IP, calculée sur notre serveur
 * à partir de la base DB-IP « IP to City Lite » (CC BY 4.0, https://db-ip.com), France seulement.
 * L'adresse IP n'est envoyée à aucun service extérieur et n'est pas conservée : seule la ville l'est.
 * N'est appelé qu'avec l'accord du visiteur (bandeau de consentement, finalité « localisation »).
 * Table : data/geo/, reconstruite chaque mois avec scripts/build-geo-fr.py.
 */
export type VisitorGeo = { city: string; region: string; department: string; postalCode: string; lat: number; lng: number; distanceKm: number };

type Table = { v4: { starts: Uint32Array; idx: Uint16Array }; v6: { starts: BigUint64Array; idx: Uint16Array }; cities: [string, string, number, number, string, string][] };
let table: Table | null | undefined;

// Base de Compiègne (même point que le CRM, crm/src/lib/business.ts).
const BASE = { lat: 49.4179, lng: 2.8261 };
const NONE = 0xffff;

function load(): Table | null {
  if (table !== undefined) return table;
  try {
    const dir = path.join(process.cwd(), 'data', 'geo');
    const read = (f: string) => gunzipSync(readFileSync(path.join(dir, f)));
    const split = <T>(buf: Buffer, size: number, make: (b: ArrayBuffer, o: number, n: number) => T) => {
      const n = buf.length / (size + 2);
      const copy = new Uint8Array(buf).buffer; // tableau aligné
      return { starts: make(copy, 0, n), idx: new Uint16Array(copy, n * size, n) };
    };
    table = {
      v4: split(read('fr-v4.bin.gz'), 4, (b, o, n) => new Uint32Array(b, o, n)),
      v6: split(read('fr-v6.bin.gz'), 8, (b, o, n) => new BigUint64Array(b, o, n)),
      cities: JSON.parse(read('fr-cities.json.gz').toString('utf8')),
    };
  } catch (e) {
    console.error(`[visitor-geo] table indisponible: ${(e as Error).message}`);
    table = null;
  }
  return table;
}

/** Dernière plage dont le début est <= valeur (recherche dichotomique). */
function find<T extends number | bigint>(starts: ArrayLike<T>, v: T) {
  let lo = 0, hi = starts.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= v) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}

function v4ToInt(ip: string) {
  return ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
}

/** 64 premiers bits d'une adresse IPv6. */
function v6Prefix(ip: string) {
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return groups.slice(0, 4).reduce((n, g) => (n << 16n) | BigInt(parseInt(g || '0', 16)), 0n);
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function lookupCity(rawIp: string | null | undefined): VisitorGeo | null {
  let ip = (rawIp ?? '').trim();
  if (ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  const kind = isIP(ip);
  if (!kind) return null;
  const t = load();
  if (!t) return null;
  let i: number;
  if (kind === 4) { const at = find(t.v4.starts, v4ToInt(ip)); i = at < 0 ? NONE : t.v4.idx[at]; }
  else { const at = find(t.v6.starts, v6Prefix(ip)); i = at < 0 ? NONE : t.v6.idx[at]; }
  const c = i === NONE ? undefined : t.cities[i];
  if (!c || !c[0]) return null;
  const [city, region, lat, lng, department = '', postalCode = ''] = c;
  return { city, region, department, postalCode, lat, lng, distanceKm: Math.round(haversineKm(BASE, { lat, lng })) };
}

/** Adresse IP du visiteur derrière le proxy de l'hébergeur. */
export function clientIp(req: Request) {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
}
