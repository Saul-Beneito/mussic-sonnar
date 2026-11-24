import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El navegador llama a /api/... y Next lo reenvía al backend: así la cookie de sesión es del mismo
  // origen que la web (localhost:3000) y no hace falta CORS.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:4000"}/:path*` }];
  },
  // Explorar ya no existe: las páginas de género están en /genero
  async redirects() {
    return [
      { source: "/explorar", destination: "/descubrir", permanent: false },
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
