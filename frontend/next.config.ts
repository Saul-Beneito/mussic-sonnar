import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Servidor independiente para la imagen de Docker (Google Cloud Run). /api se reenvía al backend en src/proxy.ts.
  output: "standalone",
  // Las páginas de género estaban en /explorar/<género>
  async redirects() {
    return [
      // www.mussicsonnar.es lleva a mussicsonnar.es: la sesión se guarda en una sola dirección
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.mussicsonnar.es" }],
        destination: "https://mussicsonnar.es/:path*",
        permanent: true,
      },
      { source: "/explorar/:genero", destination: "/genero/:genero", permanent: false },
    ];
  },
  // Portadas de álbum (Last.fm y Deezer)
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lastfm-img.freetls.fastly.net" },
      { protocol: "https", hostname: "cdn-images.dzcdn.net" },
    ],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // El frontend tiene su propio package-lock.json, separado del de la raíz del repositorio.
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
