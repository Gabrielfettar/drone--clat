"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, Check, Eye, EyeOff, MoreHorizontal, RotateCcw, Users, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

/** Vérifier, refuser, archiver un document ou changer qui le voit (bureau). */
export function DocActions({ id, status, visibleToClient, visibleToTeam, showClient = true }: { id: string; status: string; visibleToClient: boolean; visibleToTeam: boolean; showClient?: boolean }) {
  const router = useRouter();
  const send = async (body: Record<string, unknown>, ok: string) => {
    const res = await fetch(`/api/compliance/documents/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(json.error ?? "Action impossible");
    toast.success(ok);
    router.refresh();
  };
  return (
    <div className="flex items-center gap-1">
      {status === "PENDING" && (
        <>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => send({ action: "validate" }, "Document validé")}><Check className="h-3.5 w-3.5" /> Valider</Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-rose-700" onClick={() => { const r = window.prompt("Motif du refus (montré à la personne)", "Document illisible"); if (r !== null) send({ action: "reject", rejectReason: r }, "Document refusé"); }}><X className="h-3.5 w-3.5" /></Button>
        </>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label="Actions"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {showClient && <DropdownMenuItem onClick={() => send({ visibleToClient: !visibleToClient }, visibleToClient ? "Masqué au client" : "Visible dans l'espace client")}>{visibleToClient ? <EyeOff className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}{visibleToClient ? "Masquer au client" : "Montrer au client"}</DropdownMenuItem>}
          <DropdownMenuItem onClick={() => send({ visibleToTeam: !visibleToTeam }, visibleToTeam ? "Masqué aux pilotes" : "Visible par les pilotes")}><Users className="mr-2 h-4 w-4" />{visibleToTeam ? "Masquer aux pilotes" : "Montrer aux pilotes"}</DropdownMenuItem>
          <DropdownMenuSeparator />
          {status === "ARCHIVED"
            ? <DropdownMenuItem onClick={() => send({ action: "restore" }, "Document restauré")}><RotateCcw className="mr-2 h-4 w-4" /> Restaurer</DropdownMenuItem>
            : <DropdownMenuItem onClick={() => send({ action: "archive" }, "Document archivé")}><Archive className="mr-2 h-4 w-4" /> Archiver</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
