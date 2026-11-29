"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Linkedin, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";

export function FindLinkedInButton({ leadId, hasUrl }: { leadId: string; hasUrl: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const find = async () => {
    setBusy(true);
    const res = await fetch(`/api/leads/${leadId}/linkedin`, { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error ?? "Recherche impossible");
    if (json.url) {
      toast.success("Profil LinkedIn trouvé", { action: { label: "Ouvrir", onClick: () => window.open(json.url, "_blank") } });
      router.refresh();
    } else toast.info(json.message ?? "Aucun profil trouvé");
  };
  if (hasUrl) return null;
  return (
    <Button variant="outline" onClick={find} disabled={busy} size="sm">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Trouver LinkedIn
    </Button>
  );
}

export function LinkedInLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline" onClick={(e) => e.stopPropagation()}>
      <Linkedin className="h-3 w-3" /> Profil LinkedIn
    </a>
  );
}
