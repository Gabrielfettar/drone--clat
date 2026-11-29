export interface TranscriptTurn {
  time: string | null;
  speaker: string | null;
  text: string;
}

const LINE = /^\s*\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*([^:\n]{1,60}?)\s*:\s*(.*)$/;

/** Splits a Flunter / Meet transcript ("[11:22:58] Gabriel Fettar: Allô…") into speaker turns. */
export function parseTranscript(raw: string | null | undefined): TranscriptTurn[] {
  if (!raw?.trim()) return [];
  const turns: TranscriptTurn[] = [];
  for (const line of raw.replace(/\r/g, "").split("\n")) {
    if (!line.trim()) continue;
    const m = line.match(LINE);
    if (m) turns.push({ time: m[1], speaker: m[2].trim(), text: m[3].trim() });
    else if (turns.length) turns[turns.length - 1].text += `\n${line.trim()}`;
    else turns.push({ time: null, speaker: null, text: line.trim() });
  }
  return turns;
}
