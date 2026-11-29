export const MAIL_PROVIDERS = {
  privateemail: { label: "Private Email (Namecheap)", host: "mail.privateemail.com", port: 465, secure: true, imapHost: "mail.privateemail.com", imapPort: 993, help: "Identifiant = adresse email complète, mot de passe de la boîte Private Email." },
  google: { label: "Gmail / Google Workspace", host: "smtp.gmail.com", port: 465, secure: true, imapHost: "imap.gmail.com", imapPort: 993, help: "Active la validation en 2 étapes puis crée un « mot de passe d’application » (16 caractères) : ton mot de passe habituel sera refusé." },
  microsoft: { label: "Outlook / Microsoft 365", host: "smtp.office365.com", port: 587, secure: false, imapHost: "outlook.office365.com", imapPort: 993, help: "« SMTP authentifié » doit être autorisé pour cette boîte dans l’admin Microsoft 365." },
  ovh: { label: "OVH (MX Plan / Email Pro)", host: "ssl0.ovh.net", port: 465, secure: true, imapHost: "ssl0.ovh.net", imapPort: 993, help: "Identifiant = adresse email complète." },
  ionos: { label: "IONOS", host: "smtp.ionos.fr", port: 465, secure: true, imapHost: "imap.ionos.fr", imapPort: 993, help: "Identifiant = adresse email complète." },
  zoho: { label: "Zoho Mail (EU)", host: "smtp.zoho.eu", port: 465, secure: true, imapHost: "imap.zoho.eu", imapPort: 993, help: "Active l’accès IMAP dans les réglages Zoho." },
  hostinger: { label: "Hostinger", host: "smtp.hostinger.com", port: 465, secure: true, imapHost: "imap.hostinger.com", imapPort: 993, help: "Identifiant = adresse email complète." },
  custom: { label: "Autre / personnalisé", host: "", port: 587, secure: false, imapHost: "", imapPort: 993, help: "Renseigne les serveurs fournis par ton hébergeur (port 465 = SSL, 587 = STARTTLS)." },
} as const;

export type MailProviderId = keyof typeof MAIL_PROVIDERS;

export const DEFAULT_MAIL_PROVIDER: MailProviderId = "privateemail";

/** Provider of an existing mailbox: the saved one, or the preset whose SMTP host matches. */
export function detectProvider(saved?: string, host?: string): MailProviderId {
  if (saved && saved in MAIL_PROVIDERS && saved !== "custom") return saved as MailProviderId;
  const match = Object.entries(MAIL_PROVIDERS).find(([id, p]) => id !== "custom" && p.host && p.host === host?.trim().toLowerCase());
  return (match?.[0] as MailProviderId | undefined) ?? "custom";
}
