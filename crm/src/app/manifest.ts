import type { MetadataRoute } from "next";

/** Application installable sur téléphone (« Ajouter à l'écran d'accueil ») : chacun arrive dans son espace. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Drone Éclat",
    short_name: "Drone Éclat",
    description: "Gestion Drone Éclat : chantiers, documents, clients",
    start_url: "/",
    display: "standalone",
    background_color: "#0A1F37",
    theme_color: "#0A1F37",
    lang: "fr",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
