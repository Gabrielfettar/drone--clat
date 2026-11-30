import Link from "next/link";
import { notFound } from "next/navigation";
import { PhoneCall, Globe, Sparkles, CalendarDays, CheckCircle2, AlertTriangle, Euro } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { aiConfigured, aiModel } from "@/lib/ai";
import { GOOGLE_SCOPES, hasGoogleScope } from "@/lib/google";
import { dialerSecret, dialerUrl } from "@/lib/dialer-link";
import { pricingGrid } from "@/lib/deal-value";
import { voiceSettings } from "@/lib/voice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return <p className={`flex items-center gap-1.5 text-sm ${ok ? "text-emerald-700" : "text-amber-700"}`}><Icon className="h-4 w-4" /> {children}</p>;
}

const env = (k: string) => Boolean(process.env[k]);

export default async function IntegrationsPage() {
  const session = await auth();
  if (!session?.user || !can(session.user.role as Role, "settings.write")) notFound();
  const [me, websiteLeads, dialerCalls, crmCalls] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { googleRefreshToken: true, googleEmail: true, googleScopes: true } }),
    prisma.lead.count({ where: { source: "WEBSITE" } }),
    prisma.call.count({ where: { source: "dialer" } }),
    prisma.call.count({ where: { source: "crm-voice" } }),
  ]);
  const voice = await voiceSettings();
  const googleOk = Boolean(me?.googleRefreshToken) && hasGoogleScope(me?.googleScopes, GOOGLE_SCOPES.drive);
  const dialerOk = Boolean(dialerSecret() && dialerUrl());
  const prices = ["PRICE_M2_ROOF", "PRICE_M2_FACADE", "PRICE_M2_CLADDING", "PRICE_M2_SOLAR"].filter(env);
  const grid = pricingGrid();

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Intégrations</h1>
        <p className="mt-1 text-sm text-muted-foreground">Les synchronisations tournent toutes les 10 minutes. Les réglages se font dans les variables du service Railway (voir LISEZ-MOI du dossier crm/).</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Globe className="h-4 w-4 text-gold-500" /> Demandes de devis du site</CardTitle>
          <CardDescription>Chaque demande du formulaire crée un prospect, une opportunité « Demande reçue » et une tâche « Rappeler et chiffrer ».</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Status ok={env("CRM_INBOUND_SECRET")}>{env("CRM_INBOUND_SECRET") ? "Envoi direct depuis le site activé (CRM_INBOUND_SECRET)" : "Envoi direct inactif : définir CRM_INBOUND_SECRET ici et côté site (CRM_INBOUND_URL + même secret)."}</Status>
          <Status ok={env("WEBSITE_LEADS_SHEET_ID") && googleOk}>{env("WEBSITE_LEADS_SHEET_ID") ? (googleOk ? "Relecture du Google Sheet « Demandes » active (filet de sécurité)" : "Google Sheet défini, mais Google n’est pas connecté avec l’accès Drive") : "Relecture du Google Sheet inactive (WEBSITE_LEADS_SHEET_ID)."}</Status>
          <p className="text-xs text-muted-foreground">{websiteLeads} prospect(s) venus du site à ce jour.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><PhoneCall className="h-4 w-4 text-gold-500" /> Téléphone intégré</CardTitle>
          <CardDescription>Bouton « Appeler » sur les fiches et sessions d’appels sur les listes : l’appel passe par le navigateur (micro de l’ordinateur), puis se qualifie et s’enregistre sur la fiche.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Status ok={Boolean(voice)}>{voice ? `Compte Twilio renseigné${voice.source === "env" ? " (variables Railway)" : " dans le CRM"}.` : "Compte Twilio manquant."}</Status>
          <Status ok={Boolean(voice?.callerId)}>{voice?.callerId ? `Numéro affiché aux prospects : ${voice.callerId}` : "Numéro affiché manquant."}</Status>
          <p className="text-xs text-muted-foreground">{crmCalls} appel(s) passés depuis le CRM. Sans ces réglages, le bouton « Appeler » ouvre le téléphone de l’appareil.</p>
          <Button asChild variant="outline" size="sm"><Link href="/settings/telephonie">Régler le compte Twilio</Link></Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><PhoneCall className="h-4 w-4 text-gold-500" /> Dialer (3 lignes en parallèle)</CardTitle>
          <CardDescription>Envoi de listes de prospects au dialer depuis la page Prospects ; les appels et leurs qualifications reviennent sur les fiches.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Status ok={dialerOk}>{dialerOk ? `Relié à ${dialerUrl()}` : "Non relié : définir DIALER_URL et CRM_DIALER_SECRET (même valeur que CRM_LINK_SECRET côté dialer)."}</Status>
          <p className="text-xs text-muted-foreground">{dialerCalls} appel(s) reçus du dialer.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-4 w-4 text-gold-500" /> Google Workspace</CardTitle>
          <CardDescription>Agenda (rendez-vous, visites et chantiers dans l’agenda du pilote) et Drive (lecture du Google Sheet des demandes, archivage des appels).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Status ok={env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET")}>{env("GOOGLE_CLIENT_ID") ? "Identifiants OAuth Google configurés" : "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET manquants (à créer avec le compte Google Workspace)."}</Status>
          <Status ok={googleOk}>{googleOk ? `Compte ${me?.googleEmail ?? "Google"} connecté (Agenda, Drive)` : me?.googleRefreshToken ? "Accès Drive manquant : reconnecte Google." : "Ton compte Google n’est pas connecté."}</Status>
          {!googleOk && env("GOOGLE_CLIENT_ID") && <Button asChild><a href="/api/google/connect">Connecter Google</a></Button>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Euro className="h-4 w-4 text-gold-500" /> Valorisation du pipeline</CardTitle>
          <CardDescription>Estimation interne « surface × tarif au m² » pour donner une valeur aux opportunités avant le devis. Rien n’est affiché au client.</CardDescription>
        </CardHeader>
        <CardContent>
          <Status ok={grid.smallRate > 0 || grid.largeRate > 0 || prices.length > 0}>{grid.smallRate > 0 || grid.largeRate > 0 ? `Grille : ${grid.smallRate} € HT le m² sous ${grid.largeFromM2} m², ${grid.largeRate} € à partir de ${grid.largeFromM2} m²${grid.minimum ? `, minimum ${grid.minimum} € par devis` : ""}.` : "Grille non réglée : les opportunités restent « à chiffrer »."}</Status>
          <p className="mt-2 text-xs text-muted-foreground">Modifiable dans les variables Railway : PRICE_M2_SMALL, PRICE_M2_LARGE, PRICE_LARGE_FROM_M2, PRICE_MINIMUM.{prices.length ? ` Tarifs propres à une prestation : ${prices.join(", ")}.` : " Un tarif par prestation est possible avec PRICE_M2_ROOF, PRICE_M2_FACADE, PRICE_M2_CLADDING, PRICE_M2_SOLAR."}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4 text-gold-500" /> IA Claude</CardTitle>
          <CardDescription>Lecture des emails entrants, brouillons de réponse et de relance, campagnes de prospection. Rien n’est envoyé sans validation.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Status ok={aiConfigured()}>{aiConfigured() ? `Activée, modèle ${aiModel()}` : "Ajoute ANTHROPIC_API_KEY dans Railway (clé créée sur console.anthropic.com)."}</Status>
          <Link href="/sequences" className="text-xs text-gold-600 hover:underline">Voir les campagnes →</Link>
        </CardContent>
      </Card>
    </div>
  );
}
