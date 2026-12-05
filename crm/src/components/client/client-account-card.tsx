"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, KeyRound, Loader2, UserRoundCheck, UserRoundPlus, UserRoundX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Accès du client à son espace : création depuis la fiche, nouveau mot de passe, désactivation. */
export function ClientAccountCard({ leadId, email, account, canInvite }: {
  leadId: string; email: string | null; canInvite: boolean;
  account: { email: string; isActive: boolean; lastLoginAt: string | null } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [access, setAccess] = React.useState<string | null>(null);
  const act = async (action: "create" | "reset" | "disable" | "enable") => {
    setBusy(true);
    const res = await fetch(`/api/leads/${leadId}/client-account`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error ?? "Action impossible");
    if (json.password) setAccess(`Votre espace client Drone Éclat\n${window.location.origin}/login\nIdentifiant : ${json.email}\nMot de passe : ${json.password}\n\nVous y suivez votre chantier, vos devis et vos documents, et pouvez nous écrire.`);
    else toast.success(action === "disable" ? "Accès désactivé" : "Accès réactivé");
    router.refresh();
  };
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">Espace client</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {account ? (
          <p className="flex items-center gap-2">{account.isActive ? <UserRoundCheck className="h-4 w-4 text-emerald-600" /> : <UserRoundX className="h-4 w-4 text-rose-600" />}
            <span>{account.email}<span className="block text-xs text-muted-foreground">{!account.isActive ? "Accès désactivé" : account.lastLoginAt ? `Dernière connexion ${new Date(account.lastLoginAt).toLocaleDateString("fr-FR")}` : "Jamais connecté"}</span></span></p>
        ) : <p className="text-muted-foreground">Le client n’a pas encore d’accès. Il y suivrait son chantier, ses devis et ses documents, et pourrait vous écrire.</p>}
        {canInvite && (
          <div className="flex flex-wrap gap-2">
            {!account && <Button size="sm" onClick={() => act("create")} disabled={busy || !email} title={email ? undefined : "Ajoutez l'e-mail du client"}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserRoundPlus className="h-4 w-4" />} Créer son accès</Button>}
            {account && <Button size="sm" variant="outline" onClick={() => act("reset")} disabled={busy}><KeyRound className="h-3.5 w-3.5" /> Nouveau mot de passe</Button>}
            {account && <Button size="sm" variant="ghost" onClick={() => act(account.isActive ? "disable" : "enable")} disabled={busy}>{account.isActive ? "Désactiver" : "Réactiver"}</Button>}
          </div>
        )}
        {!account && !email && <p className="text-xs text-amber-700">Ajoutez d’abord l’e-mail du client sur la fiche.</p>}
        {access && (
          <div className="space-y-2 rounded-lg bg-navy-900 p-3 text-white">
            <p className="text-xs text-navy-200">À transmettre au client (ne sera plus affiché) :</p>
            <pre className="whitespace-pre-wrap text-xs">{access}</pre>
            <Button size="sm" variant="outline" className="h-7 text-xs text-navy-900" onClick={() => { navigator.clipboard.writeText(access); toast.success("Copié"); }}><Copy className="h-3.5 w-3.5" /> Copier</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
