import { parseTranscript } from "@/lib/transcript";
import { cn } from "@/lib/utils";

/**
 * Full call transcript shown as a conversation. The Drone Éclat side (the CRM user who called)
 * is aligned to the right.
 */
export function TranscriptView({ transcript, ownName }: { transcript: string; ownName?: string | null }) {
  const turns = parseTranscript(transcript);
  const speakers = [...new Set(turns.map((t) => t.speaker).filter(Boolean))] as string[];
  const own = ownName ? speakers.find((s) => s.toLowerCase().includes(ownName.split(" ")[0].toLowerCase())) : speakers[0];
  if (!speakers.length) return <p className="whitespace-pre-wrap text-foreground/80">{transcript}</p>;
  return (
    <div className="space-y-1.5">
      {turns.map((t, i) => {
        const mine = t.speaker === own;
        return (
          <div key={i} className={cn("flex", mine ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-lg px-2.5 py-1.5", mine ? "bg-gold-500/10 text-foreground" : "bg-black/[0.05] text-foreground/90")}>
              <p className="text-[10px] text-muted-foreground">{t.speaker ?? "—"}{t.time ? ` · ${t.time}` : ""}</p>
              <p className="whitespace-pre-wrap">{t.text}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
