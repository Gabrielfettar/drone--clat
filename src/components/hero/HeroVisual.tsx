import Image from 'next/image';
import { hero } from '@/content/hero';

/**
 * Fond du héros d'accueil : une vidéo en boucle si elle est fournie (src/content/hero.ts), sinon une image.
 * La vidéo ne se lance pas si le visiteur a demandé moins d'animations (prefers-reduced-motion) : l'image reste affichée.
 */
export function HeroVisual() {
  return (
    <div className="cine-hero-media">
      <Image src={hero.image.src} alt={hero.image.alt} fill priority sizes="100vw" className="cine-hero-img" style={{ objectPosition: hero.image.position }} />
      {hero.video && (
        <video className="cine-hero-video" autoPlay muted loop playsInline preload="metadata" poster={hero.image.src} aria-hidden="true">
          <source src={hero.video.webm} type="video/webm" />
          <source src={hero.video.mp4} type="video/mp4" />
        </video>
      )}
      <p className="cine-credit">{hero.credit}</p>
    </div>
  );
}
