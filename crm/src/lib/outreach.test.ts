import test from "node:test";
import assert from "node:assert/strict";
import { composeEmailBody, isOptOutReply, matchesStepCondition, preservesStepOrder, OPT_OUT_FOOTER, replyHead } from "./outreach";
import { sequenceUpdateSchema } from "./sequence-schema";
import { campaignEmail, campaignPresentationSchema, defaultCampaignPresentation } from "./campaign-email";
import { campaignCanApprove, campaignContentHash, campaignReviewValid } from "./campaign-review-core";
import { classifyOpenRequest, incomingEmailSignals, signalRate, smtpFailureKind } from "./email-signals";
import { trackingToken, verifiedTrackingId, emailTrackingUrl } from "./email-tracking";
import { CAMPAIGN_WINDOW, WARMUP_WINDOW, campaignSendSlot, campaignPlan, healthFromCounts, nextWindowStart, pacedAllowance, warmupDailyTarget, windowProgress } from "./warmup-plan";
import { warmupMessage, warmupReply } from "./warmup-content";
import { decryptSecret, encryptSecret, mergeConfigForSave, publicAccount, readMailbox } from "./mailbox";
import { audienceWhere } from "./sequence-audience";
import type { OutreachAccount } from "@prisma/client";

process.env.AUTH_SECRET = "unit-test-secret";

test("opening signals distinguish known proxies and prefetch without claiming a human read", () => {
  assert.equal(classifyOpenRequest(new Headers({ "user-agent": "Mozilla/5.0 GoogleImageProxy" })), "automated");
  assert.equal(classifyOpenRequest(new Headers({ "user-agent": "Mozilla/5.0", "sec-purpose": "prefetch;prerender" })), "automated");
  assert.equal(classifyOpenRequest(new Headers({ "user-agent": "Mozilla/5.0" })), "candidate");
  assert.equal(classifyOpenRequest(new Headers()), "unknown");
  assert.equal(signalRate(2, 4), 50);
  assert.equal(signalRate(0, 0), null);
});

test("HEAD and invalid tracking tokens return an image without recording an opening", async () => {
  const { HEAD, GET } = await import("../app/api/email-open/[token]/route");
  const head = HEAD();
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const image = await GET(new Request("https://crm.example.test/api/email-open/invalid"), { params: Promise.resolve({ token: "invalid" }) });
  assert.equal(image.headers.get("content-type"), "image/gif");
  assert.equal((await image.arrayBuffer()).byteLength, 42);
});

test("DSN reports require machine MIME, an original message id and a matching action/status", () => {
  const source = `From: Mail Delivery System <mailer-daemon@example.test>\nContent-Type: multipart/report; report-type=delivery-status; boundary="report"\n\n--report\nContent-Type: text/plain\n\nDelivery report\n--report\nContent-Type: message/delivery-status\n\nReporting-MTA: dns; example.test\nOriginal-Message-ID: <campaign-123@example.test>\n\nFinal-Recipient: rfc822; client@example.test\nAction: failed\nStatus: 5.1.1\nDiagnostic-Code: smtp; 550 Unknown user\n\n--report--`;
  const report = incomingEmailSignals(source);
  assert.equal(report.automatic, true);
  assert.deepEqual(report.deliveries, [{ messageId: "<campaign-123@example.test>", recipient: "client@example.test", action: "failed", status: "5.1.1", diagnostic: "smtp; 550 Unknown user" }]);
  assert.equal(incomingEmailSignals(source.replace("Original-Message-ID: <campaign-123@example.test>\n", "")).deliveries.length, 0);
  assert.equal(incomingEmailSignals(source.replace("Status: 5.1.1", "Status: 4.1.1")).deliveries.length, 0);
  assert.equal(incomingEmailSignals(source.replace("multipart/report; report-type=delivery-status", "multipart/mixed")).deliveries.length, 0);
  assert.equal(incomingEmailSignals(source.replace("Action: failed", "Action: delivered").replace("Status: 5.1.1", "Status: 2.0.0")).deliveries[0].action, "delivered");
  const decoded = [{ contentType: "message/delivery-status", content: "Final-Recipient: rfc822; client@example.test\nAction: failed\nStatus: 5.1.1\nDiagnostic-Code: smtp; 550 Unknown user" }, { contentType: "message/rfc822", content: "Message-ID: <campaign-123@example.test>\nSubject: Original\n\nMessage" }];
  assert.equal(incomingEmailSignals(source, decoded).deliveries.length, 1);
  assert.equal(incomingEmailSignals(source.replace("Original-Message-ID: <campaign-123@example.test>\n", ""), decoded).deliveries.length, 1);
  assert.equal(incomingEmailSignals(source, [{ contentType: "message/rfc822", content: "Message-ID: <different@example.test>\n\nAutre" }]).deliveries.length, 0);
  assert.equal(incomingEmailSignals(source.replace("report-type=delivery-status", "report-type=delivery-status-fake")).deliveries.length, 0);
});

test("automatic replies are not human replies and message references remain available", () => {
  assert.equal(incomingEmailSignals("Auto-Submitted: auto-replied\nIn-Reply-To: <original@example.test>\n\nAbsence").automatic, true);
  const reply = incomingEmailSignals("Auto-Submitted: no\nReferences: <first@example.test>\n <second@example.test>\nIn-Reply-To: <second@example.test>\n\nBonjour");
  assert.equal(reply.automatic, false);
  assert.deepEqual(reply.references, ["<first@example.test>", "<second@example.test>"]);
});

test("SMTP technical failures and temporary deferrals are not permanent recipient rejections", () => {
  assert.equal(smtpFailureKind({ code: "EAUTH", responseCode: 535 }), "TECHNICAL");
  assert.equal(smtpFailureKind({ code: "ETIMEDOUT" }), "TECHNICAL");
  assert.equal(smtpFailureKind({ responseCode: 451 }), "TECHNICAL");
  assert.equal(smtpFailureKind({ responseCode: 550 }), "REJECTED");
});

test("branded campaign HTML escapes all user content and keeps a text alternative", () => {
  const presentation = { ...defaultCampaignPresentation, brandName: '<script>alert("brand")</script>', heroUrl: "https://assets.example.test/hero.gif", ctaUrl: "https://example.test/contact", ctaLabel: "Discutons & avançons" };
  const email = campaignEmail('Bonjour <img src=x onerror="alert(1)">', "Signature <b>non HTML</b>", presentation);
  assert.doesNotMatch(email.html, /<script|<img src=x|<b>non HTML/);
  assert.match(email.html, /&lt;script&gt;/);
  assert.match(email.html, /hero\.gif/);
  assert.match(email.html, /Discutons &amp; avançons/);
  assert.ok(email.text.includes(OPT_OUT_FOOTER));
  assert.ok(email.html.includes("STOP"));
  assert.match(campaignEmail("Bonjour", "Signature", null).html, /Bonjour/);
  assert.equal(campaignPresentationSchema.safeParse({ logoUrl: "javascript:alert(1)" }).success, false);
  assert.equal(campaignPresentationSchema.safeParse({ color: "red; background:url(x)" }).success, false);
  assert.equal(campaignPresentationSchema.safeParse({ heroUrl: "pas un lien" }).success, false);
});

test("campaign review binds content, theme, senders and signatures to the tested version", () => {
  const content = { name: "Campagne", steps: [{ id: "s1", channel: "EMAIL", subject: "Bonjour", body: "Message", delayHours: 72 }], senderAccountIds: ["a"], presentation: defaultCampaignPresentation };
  const hash = campaignContentHash(content, [{ id: "a", signature: "Drone Éclat" }]);
  assert.equal(hash, campaignContentHash({ ...content }, [{ signature: "Drone Éclat", id: "a" }]));
  assert.notEqual(hash, campaignContentHash({ ...content, steps: [{ ...content.steps[0], body: "Autre message" }] }, [{ id: "a", signature: "Drone Éclat" }]));
  assert.notEqual(hash, campaignContentHash({ ...content, presentation: { ...defaultCampaignPresentation, color: "#000000" } }, [{ id: "a", signature: "Drone Éclat" }]));
  assert.notEqual(hash, campaignContentHash({ ...content, senderAccountIds: ["b"] }, [{ id: "a", signature: "Drone Éclat" }]));
  assert.notEqual(hash, campaignContentHash(content, [{ id: "a", signature: "Nouvelle signature" }]));
  assert.equal(campaignCanApprove({ testedAt: null, testedHash: hash }, hash, true), false);
  assert.equal(campaignCanApprove({ testedAt: new Date(), testedHash: "ancienne-version" }, hash, true), false);
  assert.equal(campaignCanApprove({ testedAt: new Date(), testedHash: hash }, hash, false), false);
  assert.equal(campaignCanApprove({ testedAt: new Date(), testedHash: hash }, hash, true), true);
  assert.equal(campaignCanApprove({ testedAt: null, testedHash: null }, hash, true, false), true);
  assert.equal(campaignReviewValid({ kind: "PROSPECTING", approvedAt: null, approvedHash: hash }, hash), false);
  assert.equal(campaignReviewValid({ kind: "PROSPECTING", approvedAt: new Date(), approvedHash: "ancienne-version" }, hash), false);
  assert.equal(campaignReviewValid({ kind: "PROSPECTING", approvedAt: new Date(), approvedHash: hash }, hash), true);
  assert.equal(campaignReviewValid({ kind: "FOLLOW_UP", approvedAt: null, approvedHash: null }, hash), true);
  assert.deepEqual(sequenceUpdateSchema.parse({ approvedHash: hash, testedHash: hash, approvedAt: new Date() }), {});
});

test("campaign conditions preserve legacy stop-on-reply behavior", () => {
  assert.equal(matchesStepCondition({}, false), true);
  assert.equal(matchesStepCondition({}, true), false);
  assert.equal(matchesStepCondition({ condition: "NO_REPLY" }, false), true);
  assert.equal(matchesStepCondition({ condition: "NO_REPLY" }, true), false);
  assert.equal(matchesStepCondition({ condition: "REPLIED" }, true), true);
  assert.equal(matchesStepCondition({ condition: "REPLIED" }, false), false);
});

test("live edits append steps without changing the meaning of existing indexes", () => {
  const previous = [{ id: "a" }, { id: "b" }];
  assert.equal(preservesStepOrder(previous, [...previous, { id: "c" }]), true);
  assert.equal(preservesStepOrder(previous, [{ id: "b" }, { id: "a" }]), false);
  assert.equal(preservesStepOrder(previous, [{ id: "a" }]), false);
  const step = { id: "a", channel: "EMAIL", body: "Bonjour", delayHours: 72, condition: "NO_REPLY" };
  assert.equal(sequenceUpdateSchema.safeParse({ steps: [step, step] }).success, false);
  assert.equal(sequenceUpdateSchema.safeParse({ steps: [step, { ...step, id: "b", delayHours: 96, condition: "REPLIED" }] }).success, true);
  assert.equal(sequenceUpdateSchema.safeParse({ steps: [{ ...step, delayHours: 0 }] }).success, false);
  assert.deepEqual(sequenceUpdateSchema.parse({ status: "PAUSED" }), { status: "PAUSED" });
});

test("opening pixels require a signed token and a public HTTPS origin", () => {
  const token = trackingToken("message123", "secret");
  assert.equal(verifiedTrackingId(token, "secret"), "message123");
  assert.equal(verifiedTrackingId(token, "wrong-secret"), null);
  assert.equal(verifiedTrackingId(token.replace("message123", "message456"), "secret"), null);
  assert.equal(verifiedTrackingId("bad", "secret"), null);
  assert.equal(verifiedTrackingId(token, ""), null);
  const previous = process.env.NEXTAUTH_URL;
  try {
    process.env.NEXTAUTH_URL = "http://localhost:3000";
    assert.equal(emailTrackingUrl("message123"), undefined);
    process.env.NEXTAUTH_URL = "https://crm.example.test";
    assert.ok(emailTrackingUrl("message123")?.startsWith("https://crm.example.test/api/email-open/"));
  } finally {
    if (previous === undefined) delete process.env.NEXTAUTH_URL;
    else process.env.NEXTAUTH_URL = previous;
  }
});

test("mailbox passwords are encrypted at rest and never returned to the browser", () => {
  const encrypted = encryptSecret("app-password-123");
  assert.ok(encrypted.startsWith("enc:v1:"));
  assert.notEqual(encrypted, encryptSecret("app-password-123"), "random IV");
  assert.equal(decryptSecret(encrypted), "app-password-123");
  assert.equal(decryptSecret("legacy-plain"), "legacy-plain");
  assert.equal(decryptSecret("enc:v1:corrupted"), "");

  const stored = mergeConfigForSave({}, { host: "smtp.x.fr", user: "a@x.fr", pass: "secret", imapPass: "" });
  assert.ok(String(stored.pass).startsWith("enc:v1:"));
  const kept = mergeConfigForSave(stored, { host: "smtp.y.fr", pass: "" });
  assert.equal(kept.pass, stored.pass, "blank password keeps the stored one");
  assert.equal(kept.host, "smtp.y.fr");

  const account = { id: "1", name: "Boîte", config: stored } as unknown as OutreachAccount;
  const pub = publicAccount(account);
  assert.equal(pub.config.pass, "");
  assert.equal(pub.config.hasPass, true);
  assert.equal(pub.config.hasImapPass, false);
  assert.ok(!JSON.stringify(pub).includes("secret"));
});

test("mailbox config falls back to SMTP credentials for IMAP and infers SSL", () => {
  const m = readMailbox({ name: "Boîte", config: mergeConfigForSave({}, { host: "smtp.x.fr", port: 465, user: "a@x.fr", pass: "pw", imapHost: "imap.x.fr" }) } as unknown as OutreachAccount);
  assert.equal(m.secure, true);
  assert.equal(m.fromAddress, "a@x.fr");
  assert.equal(m.imapUser, "a@x.fr");
  assert.equal(m.imapPass, "pw");
  assert.equal(m.imapPort, 993);
});

test("emails get the signature and an opt-out line", () => {
  const body = composeEmailBody("Bonjour Sandrine,\n\nMessage.\n", "Gabriel\nDrone Éclat");
  assert.match(body, /Message\.\n\nGabriel\nDrone Éclat\n\n—\n/);
  assert.ok(body.endsWith(OPT_OUT_FOOTER));
});

test("replies are detected without the quoted original", () => {
  const reply = "Oui, ça m'intéresse, appelez-moi.\n\nLe lun. 26 oct. 2026, Gabriel a écrit :\n> Répondez STOP pour ne plus recevoir";
  assert.equal(replyHead(reply), "Oui, ça m'intéresse, appelez-moi.");
  assert.equal(isOptOutReply(reply), false, "STOP in the quoted footer is not an opt-out");
  assert.equal(isOptOutReply("STOP"), true);
  assert.equal(isOptOutReply("Merci de me désinscrire de vos envois"), true);
  assert.equal(isOptOutReply("Je ne souhaite plus recevoir vos emails, ne plus me contacter"), true);
});

const DAY = 86_400_000;
// Wednesday 21 Oct 2026, 10:00 and 22:00 in Paris (UTC+2), Saturday 24 Oct 10:00
const WED_10H = new Date("2026-10-21T08:00:00Z");
const WED_22H = new Date("2026-10-21T20:00:00Z");
const SAT_10H = new Date("2026-10-24T08:00:00Z");

test("campaign volume follows the warm-up phases and never exceeds the target", () => {
  const box = (daysAgo: number, dailyQuota = 40) => ({ warmupMode: true, warmupStartedAt: new Date(WED_10H.getTime() - daysAgo * DAY), createdAt: new Date(0), dailyQuota });
  assert.equal(campaignPlan(box(0), null, WED_10H).limit, 0);
  assert.ok(campaignPlan(box(0), null, WED_10H).startsOn);
  assert.equal(campaignPlan(box(8), null, WED_10H).limit, 10);
  assert.equal(campaignPlan(box(15), null, WED_10H).limit, 20);
  assert.equal(campaignPlan(box(22), null, WED_10H).limit, 30);
  assert.equal(campaignPlan(box(40), null, WED_10H).limit, 40);
  assert.equal(campaignPlan(box(40, 15), null, WED_10H).limit, 15);
  assert.equal(campaignPlan({ ...box(0), warmupMode: false }, null, WED_10H).limit, 40);
});

test("bad inbox placement slows down or suspends prospecting", () => {
  const warm = { warmupMode: true, warmupStartedAt: new Date(0), createdAt: new Date(0), dailyQuota: 40 };
  assert.equal(campaignPlan(warm, healthFromCounts(9, 1, 0), WED_10H).limit, 40, "90 % inbox is fine");
  assert.equal(campaignPlan(warm, healthFromCounts(16, 4, 0), WED_10H).limit, 20, "80 % halves the volume");
  assert.equal(campaignPlan(warm, healthFromCounts(6, 3, 1), WED_10H).limit, 0, "60 % suspends");
  assert.equal(healthFromCounts(3, 3, 0).inboxRate, null, "not enough data");
});

test("warm-up volume adapts to the size of the mailbox network", () => {
  assert.equal(warmupDailyTarget(10, 1), 0, "no partner, no warm-up");
  assert.equal(warmupDailyTarget(0, 2), 3);
  assert.equal(warmupDailyTarget(30, 2), 5, "2 mailboxes: capped to 5/day");
  assert.equal(warmupDailyTarget(30, 4), 15);
  assert.equal(warmupDailyTarget(30, 12), 40);
  assert.equal(warmupDailyTarget(30, 12, true), 16, "weekends are quieter");
});

test("sending is limited to office hours and spread over the day", () => {
  assert.ok(windowProgress(CAMPAIGN_WINDOW, WED_10H) > 0);
  assert.equal(windowProgress(CAMPAIGN_WINDOW, WED_22H), -1);
  assert.equal(windowProgress(CAMPAIGN_WINDOW, SAT_10H), -1, "no prospecting on weekends");
  assert.ok(windowProgress(WARMUP_WINDOW, SAT_10H) > 0, "warm-up continues on weekends");
  const next = nextWindowStart(CAMPAIGN_WINDOW, WED_22H);
  assert.equal(next.toISOString(), "2026-10-22T06:30:00.000Z", "Thursday 8:30 Paris");
  assert.equal(nextWindowStart(CAMPAIGN_WINDOW, SAT_10H).toISOString(), "2026-10-26T07:30:00.000Z", "Monday 8:30 Paris (winter time)");
  assert.equal(pacedAllowance(40, -1), 0);
  assert.equal(pacedAllowance(40, 0), 1);
  assert.equal(pacedAllowance(40, 0.5), 20);
  assert.equal(pacedAllowance(40, 0.99), 40);
});

test("late campaign starts never catch up the elapsed quota in a burst", () => {
  const late = new Date("2026-10-21T14:00:00Z");
  assert.ok(pacedAllowance(40, windowProgress(CAMPAIGN_WINDOW, late)) > 20);
  const next = campaignSendSlot(40, late)!;
  assert.equal(next.getTime() - late.getTime(), 14.25 * 60_000);
  assert.ok(campaignSendSlot(10, late)!.getTime() - late.getTime() >= 57 * 60_000);
  assert.equal(campaignSendSlot(0, late), null);
});

test("campaign spacing carries across office-hour and weekend boundaries", () => {
  const friday = new Date("2026-10-23T15:55:00Z");
  assert.equal(campaignSendSlot(40, friday)?.toISOString(), "2026-10-26T07:30:00.000Z");
  assert.ok(campaignSendSlot(2000, WED_10H)!.getTime() - WED_10H.getTime() >= 60_000);
});

test("warm-up messages are varied and carry no visible marker or link", () => {
  const subjects = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const m = warmupMessage("Gabriel Fettar — Drone Éclat");
    subjects.add(m.subject);
    assert.ok(!/warmup|http/i.test(m.subject + m.body));
    assert.match(m.body, /Gabriel$/);
  }
  assert.ok(subjects.size >= 8, `only ${subjects.size} distinct subjects`);
  assert.equal(warmupReply("Paul", { subject: "Disponibilités" }).subject, "Re: Disponibilités");
  assert.equal(warmupReply("Paul", { subject: "Re: Disponibilités" }).subject, "Re: Disponibilités");
});

test("campaign audience excludes enrolled and opted-out prospects", () => {
  const where = audienceWhere("seq1", { hasEmail: true, department: "75", status: ["NEW"] }, { ownerId: "u1" });
  const json = JSON.stringify(where);
  assert.match(json, /"ownerId":"u1"/);
  assert.match(json, /"postalCode":\{"startsWith":"75"\}/);
  assert.match(json, /"email":\{"contains":"@"\}/);
  assert.match(json, /"sequenceEnrollments":\{"some":\{"sequenceId":"seq1"\}\}/);
  assert.match(json, /"tags":\{"has":"optout-email"\}/);
});
