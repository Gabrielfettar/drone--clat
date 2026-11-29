"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  Sparkles,
} from "lucide-react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";

type FieldKey =
  | "ignore"
  | "firstName"
  | "lastName"
  | "title"
  | "email"
  | "phone"
  | "siren"
  | "companyName"
  | "legalForm"
  | "industry"
  | "naf"
  | "postalCode"
  | "employeeRange"
  | "staffCount"
  | "linkedinUrl"
  | "website"
  | "city"
  | "region"
  | "country"
  | "status"
  | "source"
  | "score"
  | "tags"
  | "assignedTo"
  | "notes";

const FIELDS: { key: FieldKey; label: string; required?: boolean }[] = [
  { key: "ignore",     label: "— Ignorer —" },
  { key: "firstName",  label: "Prénom *", required: true },
  { key: "lastName",   label: "Nom *", required: true },
  { key: "title",         label: "Fonction du contact" },
  { key: "email",         label: "Email du contact" },
  { key: "phone",         label: "Téléphone du contact" },
  { key: "siren",         label: "N° SIREN / SIRET" },
  { key: "companyName",   label: "Nom de l’entreprise" },
  { key: "legalForm",     label: "Forme juridique" },
  { key: "industry",      label: "Secteur d’activité" },
  { key: "naf",           label: "Code NAF/APE" },
  { key: "postalCode",    label: "Code postal" },
  { key: "employeeRange", label: "Tranche d’effectif" },
  { key: "staffCount",    label: "Effectif estimé" },
  { key: "linkedinUrl",label: "LinkedIn URL" },
  { key: "website",    label: "Site web" },
  { key: "city",       label: "Ville" },
  { key: "region",     label: "Région" },
  { key: "country",    label: "Pays" },
  { key: "status",     label: "Statut (NEW, CONTACTED, …)" },
  { key: "source",     label: "Source (IMPORT, LINKEDIN, …)" },
  { key: "score",      label: "Score (0-100)" },
  { key: "tags",       label: "Tags (séparés par ,)" },
  { key: "assignedTo", label: "Commercial attribué (nom ou email)" },
  { key: "notes",      label: "Notes" },
];

const FIELD_LABEL: Record<FieldKey, string> = Object.fromEntries(
  FIELDS.map((f) => [f.key, f.label])
) as Record<FieldKey, string>;

/* Heuristic auto-mapping — supports FR, EN and Apollo export headers. */
function autoMap(header: string): FieldKey {
  // Normalize: lowercase, strip accents via unicode NFC, collapse spaces/dashes/dots
  const h = header
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")   // strip diacritics
    .trim()
    .replace(/[\s_\-\.#]+/g, "");      // collapse separators

  // ── First name ──────────────────────────────────────────────────────────────
  if (/^(firstname|prenom|prenomdirigeant|allocataireprenom|cafprenom|fname|givenname)$/.test(h)) return "firstName";

  // ── Last name ────────────────────────────────────────────────────────────────
  if (/^(lastname|nom|nomdirigeant|allocatairenom|cafnom|familyname|lname|surname)$/.test(h)) return "lastName";

  // ── Title / Civility ─────────────────────────────────────────────────────────
  if (/^(title|titre|civilite|role|fonction|poste|jobtitle)$/.test(h)) return "title";

  // ── Email — primary only; secondary/tertiary/status/source/confidence = ignore
  if (/^(email|mail|courriel|emailaddress|emailpro|allocatairecourriel)$/.test(h)) return "email";

  // ── Phone — personal / work direct / mobile; all other phone variants = ignore
  if (/^(numeroperso|telperso|phoneperso|personnephone|phoneperso|mobileperso)$/.test(h)) return "phone";
  if (/^(phone|tel|telephone|mobile|portable|cellphone|workdirectphone|workphone|directphone|allocatairetelephone)$/.test(h)) return "phone";
  if (/^(homephone|mobilephone)$/.test(h)) return "phone";

  // ── Personal email (French "Mail perso" column) → email field
  if (/^(mailperso|emailperso|personnalemail|emailpersonnel)$/.test(h)) return "email";

  if (/^(siren|siret|numerosiren|numerosiret|sirenentreprise)$/.test(h)) return "siren";
  if (/^(nomentreprise|raisonsociale|denomination|companyname|company|entreprise|societe|organisation|organization)$/.test(h))
    return "companyName";
  if (/^(formejuridique|legalform|statutjuridique)$/.test(h)) return "legalForm";
  if (/^(codenaf|codeape|codenape|naf|ape)$/.test(h)) return "naf";
  if (/^(secteur|secteuractivite|industry|activite|libelleactivite)$/.test(h)) return "industry";
  if (/^(codepostal|postalcode|cp)$/.test(h)) return "postalCode";
  if (/^(trancheeffectifsunitelegale|trancheeffectif|employeerange|effectifrange|effectifestime)$/.test(h)) return "employeeRange";
  if (/^(staff|staffcount|effectif|nbsalarie|employees|numberofemployees|nbemployees)$/.test(h))
    return "staffCount";

  // ── LinkedIn ─────────────────────────────────────────────────────────────────
  if (/^(linkedin|linkedinurl|personlinkedinurl|profilelinkedin|linkedinprofile)$/.test(h))
    return "linkedinUrl";

  // ── Website ──────────────────────────────────────────────────────────────────
  if (/^(website|site|url|web|siteurl|websiteurl)$/.test(h)) return "website";

  // ── Location ─────────────────────────────────────────────────────────────────
  if (/^(city|ville|commune|cafcommune)$/.test(h)) return "city";
  if (/^(region|departement|state)$/.test(h)) return "region";
  if (/^(country|pays)$/.test(h)) return "country";

  // ── Status (Apollo "Stage" column = lead stage) ───────────────────────────────
  if (/^(status|statut|stage|leadstage|leadstatus)$/.test(h)) return "status";

  // ── Source ───────────────────────────────────────────────────────────────────
  if (/^(source|origine|channel|leadsource)$/.test(h)) return "source";

  // ── Score (Apollo "Email Confidence" or explicit score) ──────────────────────
  if (/^(score|note|rating|emailconfidence)$/.test(h)) return "score";

  // ── Tags / Keywords / Lists ───────────────────────────────────────────────────
  if (/^(tag|tags|labels|lists|keywords)$/.test(h)) return "tags";

  if (/^(commercial|commercialattribue|attribuea|assignedto|owner|responsable|chargecompte)$/.test(h)) return "assignedTo";

  // ── Notes ────────────────────────────────────────────────────────────────────
  if (/^(notes?|comment|commentaire|remarques?)$/.test(h)) return "notes";

  // Everything else (Apollo metadata, email status, funding, etc.) → ignore
  return "ignore";
}

interface ParsedFile {
  fileName: string;
  headers: string[];
  rows: Record<string, unknown>[]; // raw rows keyed by original header
}

interface ImportResult {
  total: number;
  created: number;
  skippedDuplicates: number;
  errors: { row: number; reason: string }[];
}

export function ImportLeadsClient() {
  const router = useRouter();
  const [parsed, setParsed] = React.useState<ParsedFile | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, FieldKey>>({});
  const [isDragging, setIsDragging] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [result, setResult] = React.useState<ImportResult | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setResult(null);
    try {
      const buf = await file.arrayBuffer();
      // Force UTF-8 decoding so accented chars (é,è,ê…) aren't corrupted
      const wb = XLSX.read(buf, { type: "array", codepage: 65001 });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: false,
      });
      if (!json.length) {
        toast.error("Le fichier est vide.");
        return;
      }
      const headers = Object.keys(json[0]);
      const initialMapping: Record<string, FieldKey> = {};
      headers.forEach((h) => (initialMapping[h] = autoMap(h)));
      setParsed({ fileName: file.name, headers, rows: json });
      setMapping(initialMapping);
      toast.success(`${json.length} lignes détectées dans ${file.name}.`);
    } catch (e) {
      console.error(e);
      toast.error("Impossible de lire le fichier. Format CSV/XLSX valide ?");
    }
  };

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const reset = () => {
    setParsed(null);
    setMapping({});
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const submit = async () => {
    if (!parsed) return;
    const missing = ["firstName", "lastName"].filter(
      (req) => !Object.values(mapping).includes(req as FieldKey)
    );
    if (missing.length) {
      toast.error(`Champ(s) requis non mappés : ${missing.join(", ")}`);
      return;
    }

    const remapped = parsed.rows.map((row) => {
      const out: Record<string, unknown> = {};
      for (const [header, target] of Object.entries(mapping)) {
        if (target === "ignore") continue;
        const v = row[header];
        if (v === "" || v === null || v === undefined) continue;
        out[target] = v;
      }
      return out;
    });

    setImporting(true);
    try {
      const res = await fetch("/api/leads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: remapped }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Échec de l'import");
        return;
      }
      setResult(data);
      toast.success(`${data.created} leads importés.`);
      router.refresh();
    } catch (e) {
      console.error(e);
      toast.error("Erreur réseau pendant l'import.");
    } finally {
      setImporting(false);
    }
  };

  /* --- Render: success result --- */
  if (result) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-700" />
            <div>
              <p className="font-medium">Import terminé</p>
              <p className="text-sm text-muted-foreground">
                {result.created} créés · {result.skippedDuplicates} doublons ignorés ·{" "}
                {result.errors.length} erreurs
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <Stat n={result.total} label="Lignes traitées" />
            <Stat n={result.created} label="Importés" accent="emerald" />
            <Stat n={result.skippedDuplicates} label="Doublons" accent="muted" />
          </div>
        </div>

        {result.errors.length > 0 && (
          <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-rose-700">
              <AlertTriangle className="h-4 w-4" />
              {result.errors.length} ligne(s) en erreur
            </div>
            <ul className="mt-2 max-h-48 overflow-y-auto space-y-1 text-xs text-rose-700/80">
              {result.errors.slice(0, 50).map((e, i) => (
                <li key={i}>
                  Ligne {e.row + 1}: {e.reason}
                </li>
              ))}
              {result.errors.length > 50 && <li>… et {result.errors.length - 50} autres</li>}
            </ul>
          </div>
        )}

        <div className="flex gap-2">
          <Button onClick={reset} variant="outline">
            Importer un autre fichier
          </Button>
          <Button onClick={() => router.push("/leads")}>
            <Sparkles className="h-4 w-4" /> Voir les leads
          </Button>
        </div>
      </div>
    );
  }

  /* --- Render: pre-upload --- */
  if (!parsed) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-14 text-center transition-colors ${
          isDragging
            ? "border-gold-400/70 bg-gold-500/5"
            : "border-black/10 hover:border-black/20 bg-black/[0.02]"
        }`}
      >
        <div className="mb-3 rounded-full bg-gold-500/10 p-3 ring-1 ring-gold-500/20">
          <Upload className="h-6 w-6 text-gold-600" />
        </div>
        <p className="text-sm font-medium">Glisse ton fichier ici</p>
        <p className="mt-1 text-xs text-muted-foreground">
          ou clique pour parcourir · CSV, XLSX, XLS · jusqu'à 5 000 leads
        </p>
        <Button onClick={() => fileInputRef.current?.click()} className="mt-5">
          <FileSpreadsheet className="h-4 w-4" /> Choisir un fichier
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          onChange={onInputChange}
          className="hidden"
        />

        <div className="mt-6 max-w-md text-xs text-muted-foreground">
          <p className="mb-2 font-medium text-foreground/80">Modèle de colonnes recommandé :</p>
          <code className="block rounded-md bg-black/30 p-2 text-[11px] leading-relaxed text-foreground/70">
            siren, companyName, legalForm, industry, employeeRange, firstName, lastName, title, email, phone, city, postalCode
          </code>
        </div>
      </div>
    );
  }

  /* --- Render: mapping + preview --- */
  const previewRows = parsed.rows.slice(0, 5);
  const mappedRequired = ["firstName", "lastName"].every((req) =>
    Object.values(mapping).includes(req as FieldKey)
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-lg border border-black/5 bg-black/[0.02] p-3">
        <div className="flex items-center gap-3 min-w-0">
          <FileSpreadsheet className="h-5 w-5 text-gold-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{parsed.fileName}</p>
            <p className="text-xs text-muted-foreground">
              {parsed.rows.length.toLocaleString()} lignes · {parsed.headers.length} colonnes
            </p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={reset}>
          <X className="h-4 w-4" /> Changer
        </Button>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Mapping des colonnes</p>
        <p className="mb-3 text-xs text-muted-foreground">
          Pour chaque colonne de ton fichier, choisis le champ du CRM correspondant. Les colonnes "—
          Ignorer —" ne seront pas importées.
        </p>
        <div className="grid gap-2 md:grid-cols-2">
          {parsed.headers.map((h) => (
            <div
              key={h}
              className="flex items-center gap-2 rounded-lg border border-black/5 bg-black/[0.02] p-2"
            >
              <span className="flex-1 truncate text-sm font-mono text-foreground/80">{h}</span>
              <span className="text-muted-foreground">→</span>
              <Select
                value={mapping[h] ?? "ignore"}
                onValueChange={(v) => setMapping((m) => ({ ...m, [h]: v as FieldKey }))}
              >
                <SelectTrigger className="w-[200px] shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELDS.map((f) => (
                    <SelectItem key={f.key} value={f.key}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Aperçu (5 premières lignes)</p>
        <div className="overflow-x-auto rounded-lg border border-black/5">
          <table className="min-w-full text-xs">
            <thead className="bg-black/[0.03]">
              <tr>
                {parsed.headers.map((h) => (
                  <th key={h} className="px-3 py-2 text-left font-medium">
                    <div className="font-mono text-[11px] text-foreground/80">{h}</div>
                    <div className="text-[10px] text-gold-600/80">
                      {FIELD_LABEL[mapping[h] ?? "ignore"]}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row, i) => (
                <tr key={i} className="border-t border-black/5">
                  {parsed.headers.map((h) => (
                    <td key={h} className="px-3 py-2 text-foreground/80 align-top">
                      {String(row[h] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-black/5 pt-4">
        <div className="text-xs text-muted-foreground">
          {mappedRequired ? (
            <span className="text-emerald-700">✓ Champs requis mappés (Prénom, Nom)</span>
          ) : (
            <span className="text-rose-700">Mappe au minimum Prénom et Nom</span>
          )}
        </div>
        <Button onClick={submit} disabled={!mappedRequired || importing}>
          {importing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Import en cours…
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" /> Importer {parsed.rows.length.toLocaleString()} leads
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

function Stat({
  n,
  label,
  accent,
}: {
  n: number;
  label: string;
  accent?: "emerald" | "muted";
}) {
  const color =
    accent === "emerald"
      ? "text-emerald-700"
      : accent === "muted"
      ? "text-muted-foreground"
      : "text-foreground";
  return (
    <div className="rounded-lg bg-black/20 p-3">
      <p className={`font-display text-2xl font-semibold ${color}`}>{n.toLocaleString()}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
