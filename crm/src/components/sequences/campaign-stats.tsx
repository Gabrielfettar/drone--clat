import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CampaignEmailStats } from "@/lib/campaign-stats";

export function CampaignStats({ stats }: { stats: CampaignEmailStats }) {
  const rate = (count: number, percent: number | null) => percent === null ? "Non mesuré" : `${count} (${percent} %)`;
  const cards = [
    ["Fiches contactées", stats.contacted, "Une fiche CRM comptée une seule fois, même avec plusieurs relances."],
    ["Acceptés par le SMTP", stats.accepted, "Le serveur d’envoi a accepté l’email. Cela ne prouve ni sa livraison finale ni son placement en boîte de réception."],
    ["Livraison signalée", stats.delivered, "Rapports serveur positifs rapprochés de l’email exact. Ce n’est pas une preuve de lecture ni de placement hors spam."],
    ["Non-livraison signalée", stats.bounced, "Rapports serveur d’échec définitif reconnus et rapprochés. Les relances concernées sont arrêtées."],
    ["Sans avis de livraison", stats.withoutReceipt, "Acceptés SMTP, sans rapport positif ou négatif connu. Inconnu ne signifie pas non livré."],
    ["Retards signalés", stats.deferred, "Un rapport temporaire a été reçu ; l’issue finale reste inconnue sans nouveau rapport."],
    ["Refus SMTP", stats.rejected, "L’envoi a été refusé avant acceptation. À distinguer d’un retour de non-livraison reçu plus tard."],
    ["Échecs techniques / non classés", stats.technicalFailures, "Tentatives échouées : connexion, authentification, délai, préparation ou ancien échec non classé. Ce ne sont pas des adresses invalides prouvées."],
    ["Ouvertures indicatives filtrées", rate(stats.opened, stats.openRate), `Emails avec un signal hors robots/proxys connus, sur ${stats.tracked} emails acceptés avec suivi activé. Pas une preuve de lecture humaine.`],
    ["Signaux proxy / automatisés", stats.automated, "Emails dont l’image a été chargée par un proxy, préchargement ou robot identifiable. Non comptés comme signal filtré, sauf événement distinct ultérieur."],
    ["Réponses dans le fil", rate(stats.replied, stats.replyRate), "Fiches ayant répondu avec une référence à un email de campagne, hors automatisme identifié et désinscription. Taux calculé sur les fiches contactées, pas sur tous les inscrits."],
    ["Réponses moins certaines", stats.uncertainReplies, "Rattachement par adresse seulement, ou historique non reclassé. Exclus du taux de réponse au fil."],
  ] as const;
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{cards.map(([label, value, description]) => <div key={label} className="rounded-xl border bg-card/60 p-4"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 font-display text-xl font-semibold">{value}</p><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{description}</p></div>)}</div>
    <Card><CardHeader><CardTitle className="text-sm">Comment lire ces statistiques ?</CardTitle></CardHeader><CardContent className="space-y-3 text-xs leading-relaxed text-muted-foreground">
      <p><strong className="text-foreground">Fiables sur le fait observé, pas sur toute la chaîne.</strong> Une acceptation SMTP prouve seulement l’acceptation par le serveur d’envoi. Les rapports DSN sont des avis reçus par IMAP et rapprochés par identifiant du message, boîte d’envoi et adresse destinataire. Ils ne sont pas émis systématiquement et ne prouvent pas le placement en boîte de réception.</p>
      <p><strong className="text-foreground">L’ouverture reste indicative, même filtrée.</strong> Apple Mail peut télécharger les images en arrière-plan sans lecture ; Gmail et d’autres clients peuvent passer par des proxys. Les images bloquées cachent des lectures. Un transfert, votre propre consultation ou un robot non reconnu peut aussi déclencher le pixel. Aucun taux ne certifie qu’une personne a lu l’email.</p>
      <p><strong className="text-foreground">Spam : non mesurable chez vos prospects avec SMTP/IMAP seuls.</strong> Le placement observé entre vos propres boîtes de warm-up ne décrit pas celui des prospects. Ne déduisez pas « livré » de l’absence d’erreur, ni « spam » d’une absence de réponse.</p>
      <p>Le suivi est activé et tracé pour <strong>{stats.tracked} / {stats.accepted}</strong> emails acceptés. Les taux d’ouverture excluent les anciens envois sans preuve de suivi activé. {stats.legacyOpens} ancien(s) signal(aux) d’ouverture restent conservés hors de ce taux. Le filtrage s’applique aux nouveaux événements : l’historique n’est pas réinventé.</p>
      <p>Chaque email est compté une fois par indicateur, chaque fiche une fois pour les réponses. Un même email peut avoir un signal automatisé puis un signal non identifié comme automatisé : ces deux compteurs ne s’additionnent pas. Les retours de livraison apparaissent après synchronisation IMAP ; les messages automatiques reconnus ne sont plus comptés comme réponses.</p>
    </CardContent></Card>
  </div>;
}
