import { BUSINESS } from "@/lib/business";

/** Distance à vol d'oiseau (km) entre deux points. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function distanceFromBase(lat: number, lng: number) {
  return Math.round(haversineKm({ lat: BUSINESS.baseLat, lng: BUSINESS.baseLng }, { lat, lng }));
}

/**
 * Géocode une adresse française avec la Base Adresse Nationale (api-adresse.data.gouv.fr,
 * service public gratuit, sans clé). Renvoie null en cas d'échec : jamais bloquant.
 */
export async function geocodeFr(input: { address?: string | null; postalCode?: string | null; city?: string | null }) {
  const q = [input.address, input.postalCode, input.city].filter(Boolean).join(" ").trim();
  if (q.length < 3) return null;
  try {
    const url = new URL("https://api-adresse.data.gouv.fr/search/");
    url.searchParams.set("q", q);
    url.searchParams.set("limit", "1");
    if (input.postalCode && /^\d{5}$/.test(input.postalCode)) url.searchParams.set("postcode", input.postalCode);
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: { city?: string; postcode?: string; context?: string } }[] };
    const f = data.features?.[0];
    if (!f) return null;
    const [lng, lat] = f.geometry.coordinates;
    const region = f.properties.context?.split(",").pop()?.trim() || null;
    return { lat, lng, city: f.properties.city ?? null, postalCode: f.properties.postcode ?? null, region, distanceKm: distanceFromBase(lat, lng) };
  } catch {
    return null;
  }
}
