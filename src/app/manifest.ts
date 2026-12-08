import type { MetadataRoute } from "next";

// PWA — installation et fonctionnement hors-ligne
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Al-'Ilm — Le quiz islamique qui explique",
    short_name: "Al-'Ilm",
    description:
      "Quiz de culture islamique sunnite : plateau circulaire 2D/3D, 2000 questions sourcées et badgées sur 4 niveaux, modes Classique / Équipes / Coopératif, mode Professeur. Jouable hors-ligne après installation.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0B1220",
    theme_color: "#0B1220",
    lang: "fr",
    categories: ["education", "games", "family"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
