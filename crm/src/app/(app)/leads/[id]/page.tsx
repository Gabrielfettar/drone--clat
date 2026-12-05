import { CallButton } from "@/components/voice/call-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Building2,
  Home,
  Plane,
  Linkedin,
  Globe,
  CalendarClock,
  Star,
  Briefcase,
  PhoneCall,
  MessageSquare,
  CheckSquare,
  ExternalLink,
  Camera,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { LeadStatusBadge } from "@/components/leads/lead-status-badge";
import {
  LeadStatusSelect,
  LogCallDialog,
  AddNoteDialog,
  CreateTaskDialog,
  BookAppointmentDialog,
} from "@/components/leads/lead-actions";
import { ProspectNavigator } from "@/components/leads/prospect-navigator";
import { FindLinkedInButton } from "@/components/leads/find-linkedin-button";
import { SyncPipelineButton } from "@/components/leads/sync-pipeline-button";
import { FollowUpPanel, FollowUpList } from "@/components/leads/follow-up-panel";
import { EditContactDialog } from "@/components/leads/edit-contact-dialog";
import { TranscriptView } from "@/components/calls/transcript-view";
import { parseTranscript } from "@/lib/transcript";
import { aiConfigured } from "@/lib/ai";
import { EditPropertyDialog } from "@/components/leads/edit-property-dialog";
import { LeadEmails, type LeadMail } from "@/components/leads/lead-emails";
import { ImportMeetingNotesButton, MeetingInsightsView } from "@/components/leads/meeting-notes";
import { leadMailThread } from "@/lib/mail-history";
import { formatDelay, mailOriginLabel, mailStats } from "@/lib/mail-history-core";
import { readMailbox } from "@/lib/mailbox";
import { CreateInterventionDialog } from "@/components/interventions/create-intervention-dialog";
import { CreateQuoteButton } from "@/components/quotes/create-quote-button";
import { RoofEstimatePanel } from "@/components/leads/roof-estimate-panel";
import { roofView } from "@/lib/roof-estimate";
import { leadScope } from "@/lib/lead-access";
import { docsWhere } from "@/lib/compliance";
import { kindsFor } from "@/lib/compliance-catalog";
import { clientMessages } from "@/lib/client-space";
import { DocumentsCard } from "@/components/compliance/documents-card";
import { ClientAccountCard } from "@/components/client/client-account-card";
import { ClientThread } from "@/components/client/client-thread";
import { QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { euros } from "@/lib/quote-math";
import {
  ACQUISITION_SOURCE_META,
  CLIENT_TYPE_META,
  INTERVENTION_STATUS_META,
  CALL_OUTCOME_META,
  DEAL_STAGE_META,
  TASK_STATUS_META,
} from "@/lib/constants";
import { formatCurrency, fromNow, initialsOf, scoreBgColor, pappersUrl } from "@/lib/utils";
import type { Role } from "@prisma/client";

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const role = session?.user?.role as Role | undefined;

  const scope = session?.user ? leadScope(role, session.user.id) : null;
  if (!scope) notFound();
  let lead: any = null;
  try {
    lead = await prisma.lead.findFirst({
      where: { id, ...scope },
      include: {
        owner: { select: { id: true, name: true, email: true, image: true } },
        company: true,
        deals: {
          orderBy: { updatedAt: "desc" },
          include: { owner: { select: { name: true, image: true } } },
        },
        calls: {
          orderBy: { createdAt: "desc" },
          include: { user: { select: { name: true, image: true } } },
          take: 50,
        },
        interventions: { orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }], include: { pilot: { select: { name: true } } } },
        quotes: { orderBy: { createdAt: "desc" }, select: { id: true, number: true, title: true, status: true, totalHtCents: true, sentAt: true, createdAt: true } },
        tasks: {
          orderBy: { dueAt: "asc" },
          include: { owner: { select: { name: true, image: true } } },
        },
        leadFollowUps: { orderBy: { scheduledAt: "desc" }, take: 20, select: { id: true, toEmail: true, subject: true, scheduledAt: true, status: true, sentAt: true, error: true } },
        appointments: {
          orderBy: { startsAt: "desc" },
          include: { user: { select: { name: true } } },
          take: 20,
        },
        activities: {
          orderBy: { createdAt: "desc" },
          include: { user: { select: { name: true, image: true } } },
          take: 100,
        },
      },
    });
  } catch {
    /* DB might not be ready */
  }

  if (!lead) notFound();

  const canWrite = can(role, "lead.update");
  const [clientDocs, clientAccount, clientThread] = await Promise.all([
    docsWhere({ leadId: lead.id }).catch(() => []),
    prisma.user.findUnique({ where: { clientLeadId: lead.id }, select: { email: true, isActive: true, lastLoginAt: true } }).catch(() => null),
    clientMessages(lead.id).catch(() => []),
  ]);
  const pendingClientDocs = clientDocs.filter((d) => d.status === "PENDING").length;
  const lastClientMsg = clientThread.at(-1);
  const canCost = canWrite && can(role, "quote.write");
  const roof = canCost ? await roofView(lead.id).catch(() => null) : null;
  const fullName = `${lead.firstName} ${lead.lastName}`;
  // Historique mail complet (reçus, réponses, propositions, brochure, devis, mails écrits depuis la messagerie)
  const mailRows = await leadMailThread({ id: lead.id, email: lead.email }, session!.user!.id).catch(() => []);
  const mailKpi = mailStats(mailRows);
  const mails: LeadMail[] = mailRows.map((m) => ({
    id: m.id,
    direction: m.direction === "OUT" ? "OUT" : "IN",
    originLabel: mailOriginLabel(m.origin, m.direction),
    from: m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail,
    to: m.toEmail,
    subject: m.subject,
    text: (m.text ?? m.snippet ?? "").slice(0, 20_000),
    receivedAt: m.receivedAt.toISOString(),
    automated: m.isAutomated,
    mailbox: readMailbox(m.account).fromAddress,
    attachments: m.attachments.map((a) => ({ id: a.id, filename: a.filename })),
  }));
  // The most recent transcribed call is shown expanded
  const firstTranscriptIndex = lead.calls.findIndex((c: { transcript: string | null }) => Boolean(c.transcript));
  const pappersLink = pappersUrl(
    lead.company?.name || lead.companyName || lead.hospital || fullName,
    lead.company?.siren || lead.siren
  );

  return (
    <div className="space-y-6">
      {/* Back */}
      <Link href="/leads" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft className="h-3.5 w-3.5" /> Retour aux prospects
      </Link>

      {/* Header */}
      <div className="rounded-2xl border border-black/5 bg-gradient-to-br from-muted/60 via-muted/40 to-transparent p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-4">
            <Avatar className="h-16 w-16 ring-2 ring-gold-500/30">
              <AvatarFallback className="bg-gold-500/15 text-gold-600 text-lg font-semibold">
                {initialsOf(fullName)}
              </AvatarFallback>
            </Avatar>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-2xl font-semibold tracking-tight">{fullName}</h1>
                <LeadStatusBadge status={lead.status} />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                {lead.specialty && (
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5 text-gold-500" />
                    {lead.specialty}
                  </span>
                )}
                {lead.hospital && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5" />
                    {lead.hospital}
                  </span>
                )}
                {(lead.city || lead.region) && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    {[lead.city, lead.region].filter(Boolean).join(" • ")}
                    {lead.tags?.includes("ville-estimee") && <span className="text-xs text-muted-foreground" title="Estimée d’après la connexion du visiteur, avec son accord : à confirmer">(estimée)</span>}
                  </span>
                )}
                <Badge variant="outline" className="text-[10px]">{CLIENT_TYPE_META[lead.clientType as keyof typeof CLIENT_TYPE_META]?.label ?? lead.clientType}</Badge>
                {lead.distanceKm != null && <span className="text-xs">≈ {lead.distanceKm} km de la base</span>}
                {lead.quoteRef && <span className="font-mono text-xs">{lead.quoteRef}</span>}
                {lead.siren && (
                  <span className="font-mono text-xs">SIREN/SIRET {lead.siren}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ProspectNavigator type="lead" currentId={lead.id} />
            <span className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${scoreBgColor(lead.score ?? 0)}`}>
              <Star className="h-3.5 w-3.5" />
              Score {lead.score ?? 0}
            </span>
            <LeadStatusSelect leadId={lead.id} current={lead.status} canWrite={canWrite} />
            <FindLinkedInButton leadId={lead.id} hasUrl={Boolean(lead.linkedinUrl)} />
            <SyncPipelineButton leadId={lead.id} />
            {canWrite && <FollowUpPanel leadId={lead.id} leadEmail={lead.email} enabled={aiConfigured()} />}
            <BookAppointmentDialog
              leadId={lead.id}
              leadEmail={lead.email}
              leadName={fullName}
              canWrite={canWrite}
            />
            {canWrite && lead.phone && <CallButton target={{ leadId: lead.id, name: `${lead.firstName ?? ""} ${lead.lastName === "—" ? "" : lead.lastName ?? ""}`.trim() || lead.companyName || "Prospect", phone: lead.phone, company: lead.companyName }} />}
            <LogCallDialog leadId={lead.id} canWrite={canWrite} />
            <AddNoteDialog leadId={lead.id} canWrite={canWrite} />
            <CreateTaskDialog leadId={lead.id} canWrite={canWrite} />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Sidebar info */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm">Coordonnées</CardTitle>
              {canWrite && (
                <EditContactDialog
                  leadId={lead.id}
                  initial={{
                    firstName: lead.firstName ?? "", lastName: lead.lastName === "—" ? "" : lead.lastName ?? "",
                    jobTitle: lead.jobTitle ?? "", companyName: lead.companyName ?? "",
                    email: lead.email ?? "", phone: lead.phone ?? "", linkedinUrl: lead.linkedinUrl ?? "",
                    website: lead.website ?? "", siren: lead.siret ?? lead.siren ?? "",
                  }}
                />
              )}
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Field icon={Mail} label="Email" value={lead.email} link={lead.email ? `mailto:${lead.email}` : undefined} />
              <Field icon={Phone} label="Téléphone" value={lead.phone} link={lead.phone ? `tel:${lead.phone}` : undefined} />
              <Field icon={Linkedin} label="LinkedIn" value={lead.linkedinUrl} link={lead.linkedinUrl ?? undefined} />
              <Field icon={Globe} label="Site web" value={lead.website} link={lead.website ?? undefined} />
              <Field icon={ExternalLink} label="Pappers" value={pappersLink ? "Voir la fiche Pappers" : undefined} link={pappersLink ?? undefined} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm">Bien à traiter</CardTitle>
              {canWrite && (
                <EditPropertyDialog
                  leadId={lead.id}
                  initial={{
                    clientType: lead.clientType, building: lead.building ?? "", services: lead.services ?? [], surfaceM2: lead.surfaceM2 ?? null,
                    material: lead.material ?? "", height: lead.height ?? "", condition: lead.condition ?? "", access: lead.access ?? "",
                    streetAddress: lead.streetAddress ?? "", postalCode: lead.postalCode ?? "", city: lead.city ?? "", photosUrl: lead.photosUrl ?? "",
                  }}
                />
              )}
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Field icon={Home} label="Bâtiment" value={lead.building} />
              <Field icon={Plane} label="Prestations" value={lead.services?.length ? lead.services.join(" · ") : undefined} />
              <InfoRow label="Surface" value={lead.surfaceM2 ? `${lead.surfaceM2} m²` : "—"} />
              <InfoRow label="Matériau" value={lead.material ?? "—"} />
              <InfoRow label="Hauteur" value={lead.height ?? "—"} />
              <InfoRow label="État" value={lead.condition ?? "—"} />
              <InfoRow label="Accès" value={lead.access ?? "—"} />
              <Field icon={MapPin} label="Adresse" value={[lead.streetAddress, lead.postalCode, lead.city].filter(Boolean).join(" ") || undefined}
                link={lead.latitude && lead.longitude ? `https://www.geoportail.gouv.fr/carte?c=${lead.longitude},${lead.latitude}&z=19&l0=ORTHOIMAGERY.ORTHOPHOTOS::GEOPORTAIL:OGC:WMTS(1)&permalink=yes` : undefined} />
              <Field icon={Camera} label="Photos" value={lead.photosUrl ? "Voir les photos" : undefined} link={lead.photosUrl ?? undefined} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm">Rendez-vous</CardTitle>
              {canWrite && <ImportMeetingNotesButton leadId={lead.id} />}
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {lead.appointments.length === 0 ? (
                <p className="text-xs text-muted-foreground">Aucun rendez-vous planifié.</p>
              ) : (
                lead.appointments.map((a: any) => (
                  <div
                    key={a.id}
                    className="rounded-lg border border-black/5 bg-black/[0.02] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium">{a.title}</p>
                      <Badge
                        variant="outline"
                        className={`shrink-0 text-[10px] ${
                          a.status === "CANCELED"
                            ? "border-red-500/30 text-red-700"
                            : new Date(a.startsAt) < new Date()
                              ? "border-zinc-500/30 text-zinc-400"
                              : "border-emerald-500/30 text-emerald-700"
                        }`}
                      >
                        {a.status === "CANCELED" ? "Annulé" : new Date(a.startsAt) < new Date() ? "Passé" : "À venir"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {new Date(a.startsAt).toLocaleString("fr-FR", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                      {" · "}
                      {a.durationMin} min
                      {a.user?.name ? ` · ${a.user.name}` : ""}
                    </p>
                    {a.googleMeetLink && (
                      <a
                        href={a.googleMeetLink}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" /> Lien Google Meet
                      </a>
                    )}
                    {a.insights && (
                      <MeetingInsightsView insights={a.insights} url={a.notesUrl} sourceLabel={a.notesSource === "WISPR" ? "Compte rendu Wispr Flow" : a.notesSource === "MANUEL" ? "Compte rendu" : "Compte rendu Gemini"} />
                    )}
                    {(a.meetNotes || a.meetTranscript) && (
                      <details className="mt-1 text-[11px]">
                        <summary className="cursor-pointer text-gold-600">{a.insights ? "Notes complètes" : a.notesSource === "WISPR" ? "Compte rendu Wispr Flow" : "Compte rendu Gemini"}</summary>
                        <p className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap text-foreground/80">{a.meetNotes ?? a.meetTranscript}</p>
                      </details>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Relances programmées</CardTitle>
            </CardHeader>
            <CardContent>
              <FollowUpList leadId={lead.id} items={lead.leadFollowUps.map((f: any) => ({ ...f, scheduledAt: f.scheduledAt.toISOString(), sentAt: f.sentAt?.toISOString() ?? null }))} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Contexte</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <InfoRow label="Source" value={ACQUISITION_SOURCE_META[lead.source as keyof typeof ACQUISITION_SOURCE_META]?.label ?? lead.source} />
              <InfoRow label="Entreprise" value={lead.company?.name ?? lead.companyName ?? "—"} />
              <InfoRow label="Fonction" value={lead.jobTitle ?? "—"} />
              <InfoRow label="Créé" value={fromNow(lead.createdAt)} />
              <InfoRow label="Dernier contact" value={lead.lastContactAt ? fromNow(lead.lastContactAt) : "—"} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Responsable</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-3">
                <Avatar className="h-9 w-9">
                  {lead.owner?.image && <AvatarImage src={lead.owner.image} />}
                  <AvatarFallback>{initialsOf(lead.owner?.name)}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-sm font-medium">{lead.owner?.name ?? "Non attribué"}</p>
                  <p className="text-xs text-muted-foreground">{lead.owner?.email ?? "—"}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <ClientAccountCard leadId={lead.id} email={lead.email} canInvite={can(role, "client.invite")}
            account={clientAccount ? { email: clientAccount.email, isActive: clientAccount.isActive, lastLoginAt: clientAccount.lastLoginAt?.toISOString() ?? null } : null} />
        </div>

        {/* Tabs */}
        <div className="lg:col-span-2 space-y-4">
          {canCost && <RoofEstimatePanel leadId={lead.id} initial={roof} hasAddress={Boolean(lead.streetAddress)} canEditSettings={can(role, "settings.write")} />}
          <Tabs defaultValue="timeline">
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="timeline">Chronologie</TabsTrigger>
              <TabsTrigger value="emails">E-mails · {mails.length}{mailKpi.awaitingReply ? " ●" : ""}</TabsTrigger>
              <TabsTrigger value="deals">Devis · {lead.quotes.length}</TabsTrigger>
              <TabsTrigger value="interventions">Chantiers · {lead.interventions.length}</TabsTrigger>
              <TabsTrigger value="calls">Appels · {lead.calls.length}</TabsTrigger>
              <TabsTrigger value="tasks">Tâches · {lead.tasks.length}</TabsTrigger>
              <TabsTrigger value="client-space">Documents & messages · {clientDocs.length}{pendingClientDocs || lastClientMsg?.from === "client" ? " ●" : ""}</TabsTrigger>
            </TabsList>

            <TabsContent value="client-space" className="space-y-4">
              <DocumentsCard title="Documents du client" docs={clientDocs} kinds={kindsFor("CLIENT")} target={{ leadId: lead.id }} manage={canWrite} canUpload={canWrite}
                empty="Attestation TVA, accord du syndic, devis signé, PV de fin de chantier, photos… Ceux marqués « montrer au client » apparaissent dans son espace." />
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm">Messages de l’espace client</CardTitle></CardHeader>
                <CardContent>
                  <ClientThread side="team" endpoint={`/api/leads/${lead.id}/client-messages`} placeholder={clientAccount ? "Répondre au client" : "Le client verra ce message à sa première connexion"}
                    messages={clientThread.map((m) => ({ ...m, at: m.at.toISOString() }))} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="timeline">
              <Card>
                <CardContent className="p-5">
                  {lead.activities.length === 0 ? (
                    <Empty title="Pas encore d'activité" subtitle="Logguez un appel ou ajoutez une note pour démarrer la timeline." />
                  ) : (
                    <ol className="relative space-y-6 border-l border-black/5 pl-5">
                      {lead.activities.map((a: any) => (
                        <li key={a.id} className="relative">
                          <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full bg-gold-gradient ring-4 ring-background" />
                          <div className="flex items-start gap-3">
                            <Avatar className="h-7 w-7">
                              {a.user?.image && <AvatarImage src={a.user.image} />}
                              <AvatarFallback className="text-[9px] bg-secondary">{initialsOf(a.user?.name)}</AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm">
                                <span className="font-medium">{a.user?.name ?? "Système"}</span>{" "}
                                <span className="text-muted-foreground">{a.title}</span>
                              </p>
                              {a.description && (
                                <p className="mt-1 rounded-lg border border-black/5 bg-black/[0.02] p-3 text-sm text-foreground/90 whitespace-pre-wrap">
                                  {a.description}
                                </p>
                              )}
                              <p className="mt-1 text-[11px] text-muted-foreground">{fromNow(a.createdAt)}</p>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="emails">
              <Card>
                <CardContent className="p-4">
                  <LeadEmails
                    leadId={lead.id}
                    leadEmail={lead.email}
                    mails={mails}
                    canSend={can(role, "call.log")}
                    aiEnabled={aiConfigured()}
                    stats={{
                      received: mailKpi.received,
                      sent: mailKpi.sent,
                      avgResponse: formatDelay(mailKpi.avgResponseHours),
                      awaitingReply: mailKpi.awaitingReply,
                      waiting: mailKpi.waitingHours !== null ? formatDelay(mailKpi.waitingHours) : null,
                      lastExchange: (mailKpi.lastInAt ?? mailKpi.lastOutAt)?.toISOString() ?? null,
                    }}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="deals">
              <Card className="mb-4">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">Devis émis</p>
                    {can(role, "quote.write") && <CreateQuoteButton leadId={lead.id} />}
                  </div>
                  {lead.quotes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucun devis. « Créer un devis » le préremplit avec le client, l'adresse du chantier et les prestations demandées.</p>
                  ) : lead.quotes.map((q: any) => (
                    <Link key={q.id} href={`/quotes/${q.id}`} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3 transition-colors hover:bg-black/[0.04]">
                      <span className="font-mono text-xs">{q.number}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{q.title}</span>
                      <span className="text-sm font-semibold">{euros(q.totalHtCents)} HT</span>
                      <Badge variant="outline" className="text-[10px]">{QUOTE_STATUS_LABEL[q.status as keyof typeof QUOTE_STATUS_LABEL]}</Badge>
                    </Link>
                  ))}
                </CardContent>
              </Card>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Opportunités (pipeline)</p>
              <Card>
                <CardContent className="p-4">
                  {lead.deals.length === 0 ? (
                    <Empty title="Aucun devis" subtitle="Créez une opportunité depuis le pipeline, ou laissez la demande du site la créer." />
                  ) : (
                    <div className="space-y-3">
                      {lead.deals.map((deal: any) => {
                        const stage = DEAL_STAGE_META[deal.stage as keyof typeof DEAL_STAGE_META];
                        return (
                          <Link
                            key={deal.id}
                            href={`/pipeline?deal=${deal.id}`}
                            className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3 hover:bg-black/[0.04] transition-colors"
                          >
                            <Briefcase className="h-4 w-4 text-gold-600" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium">{deal.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {deal.quoteNumber ? `Devis ${deal.quoteNumber}` : "Devis non émis"}{deal.quoteSentAt ? ` · envoyé ${fromNow(deal.quoteSentAt)}` : ""}
                              </p>
                            </div>
                            <span className="text-sm font-semibold text-gold-600">{formatCurrency(deal.value)}</span>
                            <Badge variant="outline" className={`text-[10px] ${stage?.accent}`}>{stage?.label}</Badge>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="interventions">
              <Card>
                <CardContent className="p-4 space-y-3">
                  {canWrite && (
                    <div className="flex justify-end">
                      <CreateInterventionDialog
                        leadId={lead.id}
                        dealId={lead.deals.find((d: any) => d.stage !== "LOST")?.id ?? null}
                        defaults={{ title: lead.deals[0]?.title ?? `${(lead.services ?? []).join(" + ") || "Nettoyage"} — ${fullName}`, services: lead.services ?? [], surfaceM2: lead.surfaceM2 ?? null, address: lead.streetAddress ?? "", postalCode: lead.postalCode ?? "", city: lead.city ?? "", amountHt: lead.deals[0]?.value || null }}
                      />
                    </div>
                  )}
                  {lead.interventions.length === 0 ? (
                    <Empty title="Aucun chantier" subtitle="Créez le chantier quand le devis est signé : il passera l'opportunité en « Signé »." />
                  ) : (
                    <div className="space-y-2">
                      {lead.interventions.map((i: any) => {
                        const meta = INTERVENTION_STATUS_META[i.status as keyof typeof INTERVENTION_STATUS_META];
                        return (
                          <Link key={i.id} href={`/interventions/${i.id}`} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3 hover:bg-black/[0.04]">
                            <Plane className="h-4 w-4 text-gold-600" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium">{i.title}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {i.scheduledAt ? new Date(i.scheduledAt).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" }) : "Date à fixer"}
                                {i.pilot?.name ? ` · ${i.pilot.name}` : ""}{i.surfaceM2 ? ` · ${i.surfaceM2} m²` : ""}
                              </p>
                            </div>
                            {i.amountHt ? <span className="text-sm font-semibold text-gold-600">{formatCurrency(i.amountHt)}</span> : null}
                            <span className={`text-[10px] px-2 py-0.5 rounded ${meta?.color}`}>{meta?.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="calls">
              <Card>
                <CardContent className="p-4">
                  {lead.calls.length === 0 ? (
                    <Empty title="Aucun appel enregistré" subtitle="Les appels du dialer et ceux saisis à la main apparaissent ici." />
                  ) : (
                    <div className="space-y-2">
                      {lead.calls.map((c: any, i: number) => {
                        const out = CALL_OUTCOME_META[c.outcome as keyof typeof CALL_OUTCOME_META];
                        return (
                          <div key={c.id} className="flex items-start gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3">
                            <PhoneCall className={`mt-0.5 h-4 w-4 ${out?.color ?? "text-muted-foreground"}`} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <p className="text-sm font-medium">{out?.label}</p>
                                <span className="text-[11px] text-muted-foreground">{fromNow(c.createdAt)}</span>
                              </div>
                              {c.notes && <p className="mt-1 text-sm text-foreground/85 whitespace-pre-wrap">{c.notes}</p>}
                              {c.summary && <p className="mt-2 rounded-md bg-black/[0.03] p-2 text-xs text-foreground/85 whitespace-pre-wrap">{c.summary}</p>}
                              {c.transcript && (
                                <details className="mt-2 text-xs" open={i === firstTranscriptIndex}>
                                  <summary className="cursor-pointer text-gold-600">
                                    Transcription intégrale ({parseTranscript(c.transcript).length} répliques · {Math.round(c.transcript.length / 1000)}k caractères)
                                  </summary>
                                  <div className="mt-2 max-h-[28rem] overflow-y-auto pr-1">
                                    <TranscriptView transcript={c.transcript} ownName={c.user?.name} />
                                  </div>
                                </details>
                              )}
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                {c.user?.name ?? "—"} · {c.duration}s{c.source === "dialer" ? " · Dialer" : ""}
                                {c.recordingUrl && <> · <a href={c.recordingUrl} target="_blank" rel="noopener noreferrer" className="text-gold-600 hover:underline">Écouter</a></>}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="tasks">
              <Card>
                <CardContent className="p-4">
                  {lead.tasks.length === 0 ? (
                    <Empty title="Aucune tâche" subtitle="Planifiez un suivi pour ne rien manquer." />
                  ) : (
                    <div className="space-y-2">
                      {lead.tasks.map((t: any) => {
                        const meta = TASK_STATUS_META[t.status as keyof typeof TASK_STATUS_META];
                        return (
                          <div key={t.id} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3">
                            <CheckSquare className="h-4 w-4 text-gold-600" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium">{t.title}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {t.dueAt ? `Échéance ${fromNow(t.dueAt)}` : "Sans échéance"} · {t.owner?.name ?? "—"}
                              </p>
                            </div>
                            <span className={`text-[10px] px-2 py-0.5 rounded ${meta?.color}`}>{meta?.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

function Field({
  icon: Icon,
  label,
  value,
  link,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value?: string | null;
  link?: string;
}) {
  if (!value) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4" />
        <span className="text-xs">{label} —</span>
      </div>
    );
  }
  const content = (
    <div className="flex items-center gap-2">
      <Icon className="h-4 w-4 text-gold-500" />
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="truncate text-sm">{value}</p>
      </div>
    </div>
  );
  return link ? (
    <a href={link} target="_blank" rel="noreferrer" className="block hover:bg-black/[0.03] -mx-2 px-2 py-1 rounded">
      {content}
    </a>
  ) : (
    content
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{value}</span>
    </div>
  );
}

function Empty({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground max-w-xs">{subtitle}</p>
    </div>
  );
}
