import type { RequestKind } from '@/lib/requests';

/** Lien d'appel à l'action : ouvre la fenêtre (ActionDialog) ; sans JS, mène à la page contact. */
export function ActionLink({ kind, className, children, track }: { kind: RequestKind; className?: string; children: React.ReactNode; track?: string }) {
  return <a href={`/contact/#${kind}`} data-action={kind} className={className} data-track={track ?? `cta_${kind}`}>{children}</a>;
}
