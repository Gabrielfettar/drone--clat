import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function formatCompactNumber(value: number) {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value || 0);
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en").format(value || 0);
}

export function formatPercent(value: number, fractionDigits = 1) {
  return `${(value || 0).toFixed(fractionDigits)}%`;
}

export function initialsOf(name?: string | null) {
  if (!name) return "??";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");
}

export const fromNow = (date: Date | string | number) => timeAgo(date);

export function timeAgo(date: Date | string | number) {
  const d = new Date(date).getTime();
  const diff = Math.max(0, Date.now() - d);
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const day = Math.floor(h / 24);
  if (day < 7) return `${day}d ago`;
  const w = Math.floor(day / 7);
  if (w < 5) return `${w}w ago`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo}mo ago`;
  const y = Math.floor(day / 365);
  return `${y}y ago`;
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function scoreColor(score: number) {
  if (score >= 80) return "text-emerald-600";
  if (score >= 60) return "text-gold-500";
  if (score >= 40) return "text-amber-600";
  return "text-rose-600";
}

export function scoreBgColor(score: number) {
  if (score >= 80) return "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30";
  if (score >= 60) return "bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/30";
  if (score >= 40) return "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30";
  return "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30";
}

export function isOverdue(date: Date | string | number) {
  return new Date(date).getTime() < Date.now();
}

export function formatDate(date: Date | string | number) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(date));
}

export function slugifyForPappers(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove accents
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function pappersUrl(name: string | null | undefined, siren: string | null | undefined) {
  if (!siren) return null;
  const slug = slugifyForPappers(name || `siren-${siren}`);
  return `https://www.pappers.fr/entreprise/${slug}-${siren}`;
}

const deaccent = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const LEGAL_FORMS = /\b(sas|sasu|sarl|eurl|sa|sci|snc|scop|scp|selarl|selas|eirl|ei|ets|etablissements?|ste|societe|association|asso|groupe|group|france|cabinet)\b/g;

/** "ACME SAS", "Acme (S.A.S.)" and "Société Acme" give the same key. */
export function normalizeCompany(value: string | null | undefined) {
  return deaccent(value ?? "").toLowerCase().replace(/\./g, "").replace(/[^a-z0-9]+/g, " ").replace(LEGAL_FORMS, " ").replace(/\s+/g, " ").trim();
}
