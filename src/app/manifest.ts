import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Preddit",
    short_name: "Preddit",
    description: "创业与 AI 话题信息源",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0d0f12",
    theme_color: "#0d0f12",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/icon-192.png?v=6",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png?v=6",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512-maskable.png?v=6",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
