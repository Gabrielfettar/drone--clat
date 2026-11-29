/** Varied, natural-looking French business messages for warm-up conversations (no links, no tracking). */

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

const TOPICS = [
  { subject: ["Point sur le planning", "Planning de la semaine", "Organisation semaine prochaine"], line: ["Est-ce qu’on peut caler un point rapide sur le planning des prochaines semaines ?", "Je voulais faire le point sur l’organisation de la semaine prochaine.", "Tu aurais un créneau pour revoir ensemble le planning ?"] },
  { subject: ["Compte rendu de la réunion", "Suite à notre échange", "Retour sur la réunion"], line: ["Merci pour la réunion de ce matin, j’ai repris les points principaux de mon côté.", "Suite à notre échange, je te confirme que tout est noté.", "Je reviens vers toi après la réunion pour valider les prochaines étapes."] },
  { subject: ["Question sur le dossier", "Dossier en cours", "Petite question"], line: ["J’ai une petite question sur le dossier en cours, tu as deux minutes cette semaine ?", "Peux-tu me confirmer où on en est sur le dossier ?", "Je reprends le dossier demain, il me manque juste une précision de ta part."] },
  { subject: ["Planning des chantiers", "Chantiers de la semaine", "Organisation des interventions"], line: ["J’ai avancé sur le planning des prochaines interventions, je te le montre quand tu veux.", "Le planning de la semaine est presque finalisé de mon côté.", "On pourrait relire ensemble le devis avant de l’envoyer ?"] },
  { subject: ["Disponibilités", "Rendez-vous de jeudi", "Créneau pour s’appeler"], line: ["Je suis disponible jeudi après-midi ou vendredi matin, qu’est-ce qui t’arrange ?", "On maintient bien notre rendez-vous de jeudi ?", "Dis-moi quel créneau te convient pour qu’on s’appelle."] },
  { subject: ["Facture et suivi", "Suivi administratif", "Relance administrative"], line: ["Je fais le point sur le suivi administratif du mois, tout semble en ordre.", "Petite relance concernant le suivi du mois dernier, rien d’urgent.", "J’ai bien reçu les éléments, je m’occupe de la suite."] },
  { subject: ["Nouvelles du projet", "Avancement", "Où en est-on ?"], line: ["Le projet avance bien, on devrait tenir les délais.", "Je voulais te donner quelques nouvelles de l’avancement.", "On a bien progressé cette semaine, je te fais un résumé rapidement."] },
] as const;

const GREETINGS = ["Bonjour", "Bonjour à toi", "Hello", "Salut", "Bonjour,"];
const FOLLOW_UPS = [
  "Dis-moi ce que tu en penses.",
  "Tiens-moi au courant.",
  "Je reste disponible si besoin.",
  "Pas d’urgence, réponds quand tu peux.",
  "Merci d’avance pour ton retour.",
  "",
];
const CLOSINGS = ["Bonne journée", "Belle journée", "À bientôt", "Merci et bonne fin de journée", "Bien à toi", "Cordialement"];
const REPLIES = [
  "Merci pour ton message, c’est noté de mon côté.",
  "Bien reçu, je regarde ça et je reviens vers toi.",
  "Parfait, ça me convient.",
  "Merci, je te confirme d’ici demain.",
  "Top, merci pour le retour.",
  "OK pour moi, on fait comme ça.",
  "Merci, je m’en occupe dans la journée.",
  "Super nouvelle, merci !",
];

const firstName = (name: string) => name.split(/[\s—-]/)[0] || "";

export function warmupMessage(senderName: string) {
  const topic = pick(TOPICS);
  const body = [
    `${pick(GREETINGS).replace(/,$/, "")},`,
    pick(topic.line),
    pick(FOLLOW_UPS),
    `${pick(CLOSINGS)},\n${firstName(senderName)}`,
  ].filter(Boolean).join("\n\n");
  return { subject: pick(topic.subject), body };
}

export function warmupReply(senderName: string, original: { subject: string; fromName?: string }) {
  const subject = /^re\s*:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`;
  const body = [`${pick(["Bonjour", "Hello", "Salut"])},`, pick(REPLIES), `${pick(CLOSINGS)},\n${firstName(senderName)}`].join("\n\n");
  return { subject, body };
}
