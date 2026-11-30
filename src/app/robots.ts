import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/config/site';

/** Robots de Meta : lisent la balise de vérification du domaine et les aperçus de liens partagés. */
const META_BOTS = ['facebookexternalhit', 'Facebot', 'meta-externalagent'];

export default function robots(): MetadataRoute.Robots {
  // Tant que le domaine définitif n'est pas en ligne (préproduction), définir NEXT_PUBLIC_NOINDEX=1 pour bloquer l'indexation.
  // Les robots de Meta restent autorisés : sans eux, Meta ne peut ni vérifier le domaine ni afficher l'aperçu des liens.
  if (process.env.NEXT_PUBLIC_NOINDEX === '1') {
    return {
      rules: [
        { userAgent: META_BOTS, allow: '/', disallow: ['/api/', '/studio/'] },
        { userAgent: '*', disallow: '/' },
      ],
    };
  }
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/studio/'] }],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
