import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Progresso Coach",
    short_name: "Progresso Coach",
    description: "Gestão de alunos, treinos, dietas e WhatsApp para personal coaches.",
    start_url: "/",
    display: "standalone",
    background_color: "#F0EDE7",
    theme_color: "#047857",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
