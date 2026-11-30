/**
 * Visuel du héros d'accueil. Pour changer d'image ou ajouter la vidéo du vidéaste, ne modifier que ce fichier.
 * Règle : un visuel qui n'est pas un chantier Drone Éclat reste légendé comme illustration.
 */
export type HeroMedia = {
  image: { src: string; alt: string; position: string };
  video: { mp4: string; webm: string } | null;
  credit: string;
};

export const hero: HeroMedia = {
  image: {
    src: '/illustrations/libres/e_drone_toiture_commons.webp',
    alt: 'Un drone de nettoyage pulvérise de l’eau sur une toiture en tuiles',
    position: '70% 30%',
  },
  video: null,
  credit: 'Photo d’illustration · SI-DRONE prestation (CC BY-SA 4.0)',
};
