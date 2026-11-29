/** Minimal Claude Messages API client (no SDK dependency). */

export const DEFAULT_CLAUDE_MODEL = "claude-opus-5";

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const aiModel = () => process.env.ANTHROPIC_MODEL || DEFAULT_CLAUDE_MODEL;
/** Cheaper model for drafts/questionnaires/extraction — the big model stays for programs. */
export const aiFastModel = () => process.env.ANTHROPIC_MODEL_AUDIT || process.env.ANTHROPIC_MODEL_FAST || aiModel();
/** Optional override for the costly program/proposal generation. */
export const aiProgramModel = () => process.env.ANTHROPIC_MODEL_PROGRAM || aiModel();

type TextBlock = { type: "text"; text: string; cache_control?: { type: "ephemeral"; ttl?: "5m" | "1h" } };

export interface ClaudeRequest {
  system: TextBlock[];
  user: TextBlock[];
  schema: Record<string, unknown>;
  maxTokens?: number;
  model?: string; // defaults to ANTHROPIC_MODEL
  /** Per-request abort. Long structured outputs (full programs) need more than the default. */
  timeoutMs?: number;
}

export interface ClaudeResult<T> {
  data: T;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

// Marker of the human guidance block (src/lib/guidance.ts) — never trimmed
const GUIDANCE_MARKER = "\n\n## CONSIGNES DE L'UTILISATEUR";
const KEEP_END = 2_500; // the closing instruction ("Rédige…") sits right before the guidance
const MAX_OUTPUT = 32_000; // upper bound when retrying a truncated answer

/**
 * Shrinks a prompt block to `ratio` of its size by cutting the middle of the
 * CRM context (old emails, transcripts, documents), keeping its beginning
 * (identity, record), its end (the task) and the human guidance intact.
 */
export function shrinkBlock(text: string, ratio: number) {
  const idx = text.indexOf(GUIDANCE_MARKER);
  const head = idx >= 0 ? text.slice(0, idx) : text;
  const tail = idx >= 0 ? text.slice(idx) : "";
  const target = Math.floor(head.length * ratio);
  if (target >= head.length || head.length <= KEEP_END * 2) return text;
  const end = head.slice(-KEEP_END);
  return `${head.slice(0, Math.max(0, target - KEEP_END))}\n\n[… contexte CRM tronqué pour tenir dans la limite de Claude …]\n\n${end}${tail}`;
}

/** Sends a request whose answer must follow `schema` (structured outputs) and returns the parsed JSON. */
export async function claudeJson<T>(req: ClaudeRequest): Promise<ClaudeResult<T>> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY n’est pas configurée");
  const model = req.model || aiModel();
  let system = req.system;
  let user = req.user;
  let maxTokens = req.maxTokens ?? 16_000;
  const timeoutMs = req.timeoutMs ?? 280_000;
  let res: Response;
  let json: any;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { format: { type: "json_schema", schema: req.schema } },
      }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
        throw new Error(`Claude n’a pas répondu dans le délai imparti (${Math.round(timeoutMs / 60_000)} min). Relance la génération — le contexte du dossier est peut-être trop volumineux.`);
      }
      throw e;
    }
    json = await res.json().catch(() => null);
    const message: string = json?.error?.message ?? "";
    // Too much context: trim the CRM context (never the rules nor the human guidance) and retry
    if (!res.ok && attempt < 2 && /prompt is too long|too many tokens|context (window|length)/i.test(message)) {
      const m = message.match(/(\d[\d,]*)\s*tokens?\s*>\s*(\d[\d,]*)/);
      const ratio = m ? Math.min(0.9, (Number(m[2].replace(/,/g, "")) / Number(m[1].replace(/,/g, ""))) * 0.85) : 0.6;
      user = user.map((b) => ({ ...b, text: shrinkBlock(b.text, ratio) }));
      system = system.map((b, i) => (i === 0 ? b : { ...b, text: shrinkBlock(b.text, ratio) })); // block 0 = rules
      continue;
    }
    // Answer cut off: retry with a bigger output budget instead of failing
    if (res.ok && json?.stop_reason === "max_tokens" && maxTokens < MAX_OUTPUT && attempt < 3) {
      maxTokens = Math.min(MAX_OUTPUT, Math.round(maxTokens * 2.5));
      continue;
    }
    break;
  }
  if (!res.ok) throw new Error(`Claude ${res.status} : ${json?.error?.message ?? "erreur inconnue"}`);
  if (json.stop_reason === "max_tokens") throw new Error("Réponse de Claude trop longue même après relance : précise ou raccourcis la demande");
  const text = (json.content as { type: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text).join("");
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    throw new Error("Réponse de Claude illisible");
  }
  return {
    data,
    model: json.model ?? model,
    usage: {
      inputTokens: (json.usage?.input_tokens ?? 0) + (json.usage?.cache_read_input_tokens ?? 0) + (json.usage?.cache_creation_input_tokens ?? 0),
      outputTokens: json.usage?.output_tokens ?? 0,
    },
  };
}
