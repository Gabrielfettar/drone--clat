import Link from "next/link";
import { notFound } from "next/navigation";
import { Inbox, Mail, MailOpen, Send, Users, Settings2, ExternalLink, Flame, Paperclip } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { inboxAccountWhere, inboxMessageWhere } from "@/lib/inbox-access";
import { readMailbox } from "@/lib/mailbox";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ConnectionBadge, formatDateTime } from "@/components/mailboxes/status";
import { AiDraftButton, AnalyzeInboxButton, ConvertLeadButton, IngestLeadsButton, ReplyBox, SyncInboxButton } from "@/components/inbox/inbox-actions";
import type { Prisma, Role } from "@prisma/client";

type Search = { account?: string; filter?: string; warmup?: string; q?: string; m?: string; page?: string; kind?: string };
const PAGE_SIZE = 50;

const ENROLLMENT_LABELS: Record<string, string> = {
  ACTIVE: "en cours", PAUSED: "en pause", COMPLETED: "terminée", REPLIED: "arrêtée (a répondu)", OPTED_OUT: "désinscrit", BOUNCED: "adresse en erreur",
};

export default async function InboxPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await auth();
  if (!session?.user || !can(session.user.role as Role, "call.log")) notFound();
  const sp = await searchParams;
  const ownerId = session.user.id;
  const page = Math.max(1, Number(sp.page) || 1);
  const filter = sp.filter ?? "all";

  const href = (patch: Partial<Search>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) next.set(k, String(v));
    return `/inbox?${next.toString()}`;
  };

  const kind = sp.kind === "TEAM" ? "TEAM" : "OUTREACH";
  const visible = inboxMessageWhere(ownerId);
  const accounts = await prisma.outreachAccount.findMany({ where: { ...inboxAccountWhere(ownerId), channel: "EMAIL", kind }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
  const where: Prisma.InboxMessageWhereInput = {
    AND: [visible, { account: { kind } }],
    ...(sp.account ? { accountId: sp.account } : {}),
    ...(filter === "sent" ? { direction: "OUT" } : { direction: "IN" }),
    ...(filter === "unread" ? { read: false } : {}),
    ...(filter === "prospects" ? { leadId: { not: null } } : {}),
    ...(sp.warmup === "1" ? {} : { isWarmup: false }),
    ...(sp.q ? { OR: [{ subject: { contains: sp.q, mode: "insensitive" } }, { fromEmail: { contains: sp.q, mode: "insensitive" } }, { fromName: { contains: sp.q, mode: "insensitive" } }, { toEmail: { contains: sp.q, mode: "insensitive" } }] } : {}),
  };
  const [messages, total, unread, prospectReplies] = await Promise.all([
    prisma.inboxMessage.findMany({
      where, orderBy: { receivedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      select: { id: true, fromName: true, fromEmail: true, toEmail: true, subject: true, snippet: true, receivedAt: true, read: true, direction: true, isWarmup: true, leadId: true, accountId: true, messageId: true, _count: { select: { attachments: true } } },
    }),
    prisma.inboxMessage.count({ where }),
    prisma.inboxMessage.count({ where: { AND: [visible, { account: { kind } }], direction: "IN", read: false, isWarmup: false } }),
    prisma.inboxMessage.count({ where: { AND: [visible, { account: { kind } }], direction: "IN", leadId: { not: null } } }),
  ]);

  const selected = sp.m
    ? await prisma.inboxMessage.findFirst({
        where: { AND: [{ id: sp.m }, visible] },
        include: {
          account: true,
          lead: { select: { id: true, firstName: true, lastName: true, companyName: true, status: true, sequenceEnrollments: { select: { status: true, sequence: { select: { id: true, name: true } } } } } },
          attachments: { select: { id: true, filename: true, size: true } },
        },
      })
    : null;
  // Opening a message marks it read, like a real mail client
  if (selected && !selected.read && selected.direction === "IN") {
    await prisma.inboxMessage.updateMany({ where: { id: selected.id, read: false }, data: { read: true } }).catch(() => {});
    selected.read = true;
  }
  // For sent messages, join the campaign message by Message-ID to show delivery/open evidence
  const sentIds = [...messages.filter((m) => m.direction === "OUT" && m.messageId).map((m) => m.messageId!), ...(selected?.direction === "OUT" && selected.messageId ? [selected.messageId] : [])];
  const outreachByMessageId = new Map(
    sentIds.length
      ? (await prisma.outreachMessage.findMany({
          where: { externalId: { in: sentIds }, channel: "EMAIL" },
          select: { externalId: true, status: true, sentAt: true, deliveredAt: true, bouncedAt: true, openCandidateAt: true, automatedOpenAt: true, repliedAt: true },
        })).map((o) => [o.externalId!, o])
      : [],
  );
  const correspondent = selected ? (selected.direction === "OUT" ? selected.toEmail ?? "" : selected.fromEmail) : "";
  const thread = selected
    ? await prisma.inboxMessage.findMany({
        where: {
          AND: [visible],
          id: { not: selected.id },
          OR: selected.leadId ? [{ leadId: selected.leadId }] : [{ fromEmail: correspondent }, { toEmail: { contains: correspondent } }],
        },
        orderBy: { receivedAt: "desc" }, take: 20,
        select: { id: true, direction: true, subject: true, snippet: true, receivedAt: true },
      })
    : [];
  const accountName = new Map(accounts.map((a) => [a.id, readMailbox(a).fromAddress]));
  const hasImap = accounts.some((a) => readMailbox(a).imapHost);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Boîte de réception</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {kind === "TEAM"
              ? "Emails des boîtes de l’équipe — suivi clients, administratif. L’agent IA prépare les réponses, tu valides avant envoi."
              : `Emails de prospection · ${unread} non lu(s) · ${prospectReplies} réponse(s) de prospects. Une réponse d’un prospect arrête automatiquement sa campagne.`}
          </p>
        </div>
        <div className="flex gap-2">
          {kind === "TEAM" && <><IngestLeadsButton /><AnalyzeInboxButton days={7} /></>}
          <Button asChild variant="ghost"><Link href="/settings/outreach"><Settings2 className="h-4 w-4" /> Boîtes mail</Link></Button>
          <SyncInboxButton />
        </div>
      </div>

      <div className="flex gap-1 rounded-xl border border-black/10 bg-black/[0.03] p-1 text-sm w-fit">
        {([["OUTREACH", "Prospection"], ["TEAM", "Clients & équipe"]] as const).map(([k, label]) => (
          <Link key={k} href={href({ kind: k === "OUTREACH" ? undefined : "TEAM", account: undefined, m: undefined, page: undefined })}
            className={cn("rounded-lg px-4 py-1.5 transition-colors", kind === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {label}
          </Link>
        ))}
      </div>

      {!hasImap ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <Inbox className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">Aucune boîte mail avec réception (IMAP) configurée</p>
            <p className="max-w-md text-sm text-muted-foreground">Connecte une boîte mail pour voir ici les emails reçus et les réponses de tes prospects.</p>
            <Button asChild><Link href="/settings/outreach">Connecter une boîte mail</Link></Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "all", label: "Reçus", icon: Mail },
              { id: "unread", label: "Non lus", icon: MailOpen },
              { id: "prospects", label: "Réponses prospects", icon: Users },
              { id: "sent", label: "Réponses envoyées", icon: Send },
            ].map((f) => (
              <Link key={f.id} href={href({ filter: f.id, page: undefined, m: undefined })}
                className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors", filter === f.id ? "bg-black/10 text-foreground" : "text-muted-foreground hover:bg-black/[0.05]")}>
                <f.icon className="h-3.5 w-3.5" /> {f.label}
              </Link>
            ))}
            <span className="mx-1 h-4 w-px bg-black/10" />
            <Link href={href({ account: undefined, page: undefined, m: undefined })} className={cn("rounded-lg px-3 py-1.5 text-xs", !sp.account ? "bg-black/10" : "text-muted-foreground hover:bg-black/[0.05]")}>Toutes les boîtes</Link>
            {accounts.map((a) => (
              <Link key={a.id} href={href({ account: a.id, page: undefined, m: undefined })} className={cn("rounded-lg px-3 py-1.5 text-xs", sp.account === a.id ? "bg-black/10" : "text-muted-foreground hover:bg-black/[0.05]")}>
                {readMailbox(a).fromAddress}
              </Link>
            ))}
            <Link href={href({ warmup: sp.warmup === "1" ? undefined : "1", m: undefined })} className={cn("ml-auto inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs", sp.warmup === "1" ? "bg-sky-500/15 text-sky-700" : "text-muted-foreground hover:bg-black/[0.05]")}>
              <Flame className="h-3.5 w-3.5" /> {sp.warmup === "1" ? "Masquer" : "Afficher"} le warm-up
            </Link>
          </div>

          {sp.account && (() => {
            const a = accounts.find((x) => x.id === sp.account);
            return a ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <ConnectionBadge label="Envoi" status={a.smtpStatus} error={a.smtpError} />
                <ConnectionBadge label="Réception" status={a.imapStatus} error={a.imapError} />
                <span>Dernière synchro : {formatDateTime(a.lastSyncAt)}</span>
                {a.imapStatus === "ERROR" && <span className="text-rose-700">{a.imapError}</span>}
              </div>
            ) : null;
          })()}

          <form action="/inbox" className="flex gap-2">
            {sp.account && <input type="hidden" name="account" value={sp.account} />}
            {sp.filter && <input type="hidden" name="filter" value={sp.filter} />}
            {kind === "TEAM" && <input type="hidden" name="kind" value="TEAM" />}
            <Input name="q" defaultValue={sp.q} placeholder="Rechercher par objet, expéditeur…" className="max-w-sm" />
            <Button type="submit" variant="outline">Rechercher</Button>
          </form>

          <div className="grid gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
            <Card className="overflow-hidden">
              <div className="max-h-[70vh] divide-y divide-black/5 overflow-y-auto">
                {messages.length === 0 && (
                  <p className="p-6 text-center text-sm text-muted-foreground">Aucun email. Clique sur « Synchroniser » pour récupérer les derniers messages.</p>
                )}
                {messages.map((m) => {
                  const outreach = m.direction === "OUT" && m.messageId ? outreachByMessageId.get(m.messageId) : undefined;
                  return (
                  <Link key={m.id} href={href({ m: m.id })}
                    className={cn("block px-4 py-3 transition-colors hover:bg-black/[0.03]", selected?.id === m.id && "bg-black/[0.06]", !m.read && m.direction === "IN" && "border-l-2 border-gold-400")}>
                    <div className="flex items-center justify-between gap-2">
                      <p className={cn("flex min-w-0 items-center gap-1.5 truncate text-sm", !m.read && m.direction === "IN" ? "font-semibold" : "text-foreground/80")}>
                        {!m.read && m.direction === "IN" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" />}
                        {m.direction === "OUT" ? `À : ${m.toEmail}` : m.fromName || m.fromEmail}
                        {m._count.attachments > 0 && <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />}
                      </p>
                      <span className="shrink-0 text-[10px] text-muted-foreground">{formatDateTime(m.receivedAt)}</span>
                    </div>
                    <p className="truncate text-xs">{m.subject}</p>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      {m.leadId && <Badge variant="gold" className="px-1.5 py-0 text-[9px]">Prospect</Badge>}
                      {m.isWarmup && <Badge variant="sky" className="px-1.5 py-0 text-[9px]">Warm-up</Badge>}
                      {outreach && (
                        outreach.bouncedAt ? <Badge variant="rose" className="px-1.5 py-0 text-[9px]">Non distribué</Badge>
                        : outreach.repliedAt ? <Badge variant="emerald" className="px-1.5 py-0 text-[9px]">Répondu</Badge>
                        : outreach.openCandidateAt ? <Badge variant="outline" className="px-1.5 py-0 text-[9px]">Ouvert (détecté)</Badge>
                        : outreach.deliveredAt ? <Badge variant="outline" className="px-1.5 py-0 text-[9px]">Distribué</Badge>
                        : outreach.sentAt ? <Badge variant="outline" className="px-1.5 py-0 text-[9px]">Envoyé</Badge>
                        : null
                      )}
                      <p className="truncate text-[11px] text-muted-foreground">{m.snippet}</p>
                    </div>
                    {!sp.account && accounts.length > 1 && <p className="mt-0.5 truncate text-[10px] text-muted-foreground/70">→ {accountName.get(m.accountId)}</p>}
                  </Link>
                  );
                })}
              </div>
              {total > PAGE_SIZE && (
                <div className="flex items-center justify-between border-t border-black/5 px-4 py-2 text-xs text-muted-foreground">
                  <span>{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} sur {total}</span>
                  <div className="flex gap-2">
                    {page > 1 && <Link href={href({ page: String(page - 1), m: undefined })} className="hover:text-foreground">Précédent</Link>}
                    {page * PAGE_SIZE < total && <Link href={href({ page: String(page + 1), m: undefined })} className="hover:text-foreground">Suivant</Link>}
                  </div>
                </div>
              )}
            </Card>

            <Card>
              <CardContent className="pt-5">
                {!selected ? (
                  <p className="py-16 text-center text-sm text-muted-foreground">Sélectionne un email pour le lire.</p>
                ) : (
                  <div className="space-y-4">
                    {selected.direction === "OUT" && (() => {
                      const o = selected.messageId ? outreachByMessageId.get(selected.messageId) : undefined;
                      if (!o) return null;
                      const status = o.bouncedAt
                        ? { label: `Non distribué — rebond signalé le ${formatDateTime(o.bouncedAt)}`, cls: "text-rose-700" }
                        : o.repliedAt
                        ? { label: `Réponse reçue le ${formatDateTime(o.repliedAt)}`, cls: "text-emerald-700" }
                        : o.openCandidateAt
                        ? { label: `Ouverture détectée le ${formatDateTime(o.openCandidateAt)}${o.automatedOpenAt ? " (+ signaux automatiques)" : ""} — indicatif, pas une preuve de lecture`, cls: "text-muted-foreground" }
                        : o.deliveredAt
                        ? { label: `Distribué (rapport serveur) le ${formatDateTime(o.deliveredAt)}`, cls: "text-muted-foreground" }
                        : o.sentAt
                        ? { label: `Accepté par le serveur SMTP le ${formatDateTime(o.sentAt)} — la réception en boîte n’est pas confirmée`, cls: "text-muted-foreground" }
                        : { label: "En attente d’envoi", cls: "text-muted-foreground" };
                      return <p className={`rounded-lg border border-black/10 px-3 py-2 text-xs ${status.cls}`}>{status.label}</p>;
                    })()}
                    <div className="space-y-1 border-b border-black/5 pb-3">
                      <h2 className="text-lg font-semibold leading-snug">{selected.subject}</h2>
                      <p className="text-sm">
                        <span className="text-muted-foreground">De : </span>{selected.fromName ? `${selected.fromName} <${selected.fromEmail}>` : selected.fromEmail}
                      </p>
                      <p className="text-xs text-muted-foreground">À : {selected.toEmail ?? readMailbox(selected.account).fromAddress} · {formatDateTime(selected.receivedAt)}</p>
                    </div>

                    {selected.lead && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gold-500/20 bg-gold-500/5 p-3 text-xs">
                        <span>Prospect :</span>
                        <Link href={`/leads/${selected.lead.id}`} className="inline-flex items-center gap-1 font-medium text-gold-600 hover:underline">
                          {selected.lead.firstName} {selected.lead.lastName}{selected.lead.companyName ? ` · ${selected.lead.companyName}` : ""} <ExternalLink className="h-3 w-3" />
                        </Link>
                        {selected.lead.sequenceEnrollments.map((e) => (
                          <Link key={e.sequence.id} href={`/sequences/${e.sequence.id}`}>
                            <Badge variant="outline" className="text-[10px]">{e.sequence.name} : {ENROLLMENT_LABELS[e.status] ?? e.status}</Badge>
                          </Link>
                        ))}
                      </div>
                    )}

                    <pre className="max-h-[45vh] overflow-y-auto whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-foreground/90">{selected.text || selected.snippet || "(contenu vide)"}</pre>

                    {selected.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {selected.attachments.map((a) => (
                          <a key={a.id} href={`/api/attachments/${a.id}`} className="inline-flex items-center gap-1 rounded-md border border-black/10 px-2 py-1 text-xs hover:bg-black/[0.03]">
                            <Paperclip className="h-3 w-3" /> {a.filename} <span className="text-muted-foreground">({Math.max(1, Math.round(a.size / 1024))} Ko)</span>
                          </a>
                        ))}
                      </div>
                    )}

                    {selected.direction === "IN" && (
                      <div className="border-t border-black/5 pt-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs text-muted-foreground">Répondre depuis {readMailbox(selected.account).fromAddress}</p>
                          <div className="flex gap-2">
                            {!selected.lead && <ConvertLeadButton id={selected.id} />}
                            <AiDraftButton id={selected.id} />
                          </div>
                        </div>
                        {selected.draft && selected.draftAction !== "AGENT" && (
                          <div className="rounded-lg border border-gold-500/30 bg-gold-500/5 p-3 text-xs">
                            <p className="mb-1 flex items-center gap-1.5 font-medium">
                              Brouillon IA{selected.draftAction ? ` — ${{ REPLY: "Réponse", RDV: "Proposition de RDV", PROPOSAL: "Proposition commerciale", INFO: "À archiver" }[selected.draftAction] ?? selected.draftAction}` : ""}
                            </p>
                            <p className="whitespace-pre-wrap text-muted-foreground">{selected.draft}</p>
                          </div>
                        )}
                        <ReplyBox id={selected.id} to={selected.fromEmail} initial={selected.draftAction === "AGENT" ? undefined : selected.draft ?? undefined} />
                      </div>
                    )}

                    {thread.length > 0 && (
                      <div className="space-y-2 border-t border-black/5 pt-4">
                        <p className="text-xs uppercase tracking-wider text-muted-foreground">Autres échanges avec ce contact</p>
                        {thread.map((t) => (
                          <Link key={t.id} href={href({ m: t.id })} className="block rounded-md border border-black/5 px-3 py-2 text-xs hover:bg-black/[0.03]">
                            <span className="text-muted-foreground">{t.direction === "OUT" ? "Envoyé" : "Reçu"} · {formatDateTime(t.receivedAt)} · </span>{t.subject}
                            <p className="truncate text-muted-foreground">{t.snippet}</p>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
