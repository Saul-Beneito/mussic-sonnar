import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { DialogoPlaylist } from "@/components/dialogo-playlist";
import { SiteHeader } from "@/components/site-header";
import { getCurrentUser } from "@/lib/api-server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Mussic Sonnar", template: "%s · Mussic Sonnar" },
  description: "Encuentra tu próximo sonido favorito",
};

async function Cabecera() {
  return <SiteHeader user={await getCurrentUser()} />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<div className="h-16 border-b border-line" />}>
          <Cabecera />
        </Suspense>
        <div className="flex flex-1 flex-col">{children}</div>
        <Suspense>
          <DialogoPlaylist />
        </Suspense>
        {/* En el móvil deja sitio para la barra de abajo */}
        <footer className="border-t border-line pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-center text-xs text-muted lg:pb-6">
          <p>Mussic Sonnar</p>
          <p className="mt-1">
            Contacto:{" "}
            <a href="mailto:musicsonnarr@gmail.com" className="text-accent-soft hover:underline">
              musicsonnarr@gmail.com
            </a>
          </p>
        </footer>
      </body>
    </html>
  );
}
