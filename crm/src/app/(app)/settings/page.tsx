import { redirect } from "next/navigation";
import Link from "next/link";
import { Bell, Calendar, Lock, Palette, ShieldCheck, Users2, Database, Sparkles } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { can, ROLE_LABELS, ROLE_BADGE_CLASS } from "@/lib/permissions";
import { APP } from "@/lib/constants";
import { initialsOf } from "@/lib/utils";
import { DangerZoneCard } from "@/components/admin/danger-zone";
import { NafBackfillButton } from "@/components/admin/naf-backfill-button";
import { GOOGLE_SCOPES, hasGoogleScope } from "@/lib/google";
import type { Role } from "@prisma/client";

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const user = session.user;
  const role = user.role as Role;

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { googleRefreshToken: true, googleEmail: true, googleScopes: true },
  });
  const googleConnected = Boolean(dbUser?.googleRefreshToken);
  const googleUpToDate = hasGoogleScope(dbUser?.googleScopes, GOOGLE_SCOPES.drive);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Paramètres</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Profil, sécurité, préférences et configuration du workspace
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users2 className="h-4 w-4 text-gold-500" />
            <CardTitle className="text-base">Profil</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-5">
            <Avatar className="h-16 w-16">
              {user.image && <AvatarImage src={user.image} />}
              <AvatarFallback className="bg-secondary text-lg">{initialsOf(user.name)}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-[260px] space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Nom</Label>
                  <Input defaultValue={user.name ?? ""} disabled />
                </div>
                <div className="space-y-1.5">
                  <Label>Email</Label>
                  <Input type="email" defaultValue={user.email ?? ""} disabled />
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">Rôle:</span>
                <span className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${ROLE_BADGE_CLASS[role]}`}>
                  {ROLE_LABELS[role]}
                </span>
              </div>
            </div>
            <Button variant="outline" disabled>Sauvegarder</Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-gold-500" />
              <CardTitle className="text-base">Sécurité</CardTitle>
            </div>
            <CardDescription>Mot de passe et sessions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Mot de passe actuel</Label>
              <Input type="password" placeholder="••••••••" disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Nouveau mot de passe</Label>
              <Input type="password" placeholder="12 caractères minimum" disabled />
            </div>
            <Button variant="outline" disabled>Changer le mot de passe</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-gold-500" />
              <CardTitle className="text-base">Google Calendar & Meet</CardTitle>
            </div>
            <CardDescription>
              Requis pour envoyer des invitations Google Meet aux clients
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {googleConnected ? (
              <div className="space-y-2">
                <p className="text-sm">
                  <span className="text-emerald-600">Connecté</span>
                  {dbUser?.googleEmail && (
                    <span className="text-muted-foreground"> — {dbUser.googleEmail}</span>
                  )}
                </p>
                {!googleUpToDate && (
                  <p className="text-xs text-amber-700">
                    Reconnecte Google pour autoriser l’accès Drive (lecture du Google Sheet des demandes du site).
                  </p>
                )}
                <a href="/api/google/connect">
                  <Button variant={googleUpToDate ? "outline" : "default"}>Reconnecter</Button>
                </a>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  Connecte ton compte Google Workspace pour créer des rendez-vous Meet depuis le CRM.
                </p>
                <a href="/api/google/connect">
                  <Button>Connecter Google</Button>
                </a>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-gold-500" />
              <CardTitle className="text-base">Notifications</CardTitle>
            </div>
            <CardDescription>Comment tu reçois tes alertes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Toggle label="Tâches à échéance" description="Recevoir une alerte quand une tâche est due" defaultOn />
            <Toggle label="Nouveaux leads assignés" description="Quand un lead te revient" defaultOn />
            <Toggle label="Deals gagnés / perdus" description="Notifications de changement de stage critique" />
            <Toggle label="Digest hebdomadaire" description="Résumé chaque lundi" defaultOn />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-gold-500" />
              <CardTitle className="text-base">Apparence</CardTitle>
            </div>
            <CardDescription>Thème {APP.name}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {APP.name} utilise un thème marine et bleu Drone Éclat. Le mode clair sera disponible prochainement.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-gold-500" />
              <CardTitle className="text-base">Sécurité workspace</CardTitle>
            </div>
            <CardDescription>Réservé aux administrateurs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Toggle label="2FA obligatoire" description="Authentification à deux facteurs" />
            <Toggle label="Rate limiting renforcé" description="Protection contre les abus" defaultOn />
            <Toggle label="Journal d'audit" description="Tracer toutes les actions sensibles" defaultOn />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-gold-500" />
            <CardTitle className="text-base">Données & exports</CardTitle>
          </div>
          <CardDescription>Export CSV et conformité RGPD</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" disabled>Exporter les leads</Button>
          <Button variant="outline" disabled>Exporter les deals</Button>
          <Button variant="outline" disabled>Exporter les campagnes</Button>
          <Button variant="outline" disabled>
            <Sparkles className="h-4 w-4" /> Générer rapport mensuel
          </Button>
          {role === "SUPER_ADMIN" && <NafBackfillButton />}
        </CardContent>
      </Card>

      {can(role, "settings.write") && <Card>
        <CardHeader><CardTitle>Intégrations : site, dialer, Google, IA</CardTitle><CardDescription>Demandes de devis du site, lien avec le dialer, Google Workspace, tarifs au m² et IA.</CardDescription></CardHeader>
        <CardContent><Button asChild variant="outline"><Link href="/settings/integrations">Gérer les intégrations</Link></Button></CardContent>
      </Card>}

      {can(role, "call.log") && <Card>
        <CardHeader><CardTitle>Boîtes mail de prospection</CardTitle><CardDescription>Connecter les boîtes (SMTP + IMAP), tester l’envoi et la réception, régler quotas et warm-up.</CardDescription></CardHeader>
        <CardContent><Button asChild variant="outline"><Link href="/settings/outreach">Gérer les boîtes mail</Link></Button></CardContent>
      </Card>}

      {role === "SUPER_ADMIN" && <DangerZoneCard />}
    </div>
  );
}

function Toggle({ label, description, defaultOn }: { label: string; description: string; defaultOn?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch defaultChecked={defaultOn} />
    </div>
  );
}
