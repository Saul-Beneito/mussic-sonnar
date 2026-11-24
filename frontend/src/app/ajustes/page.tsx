import type { Metadata } from "next";
import { Suspense } from "react";
import { GuestBanner } from "@/components/guest-banner";
import { LoginPrompt, PageHeader } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api-server";
import { Ajustes } from "./ajustes";

export const metadata: Metadata = { title: "Ajustes de cuenta" };

async function Contenido() {
  const user = await getCurrentUser();
  if (!user) return <LoginPrompt next="/ajustes" text="Inicia sesión para ver los ajustes de tu cuenta." />;
  if (user.isGuest) {
    return (
      <GuestBanner
        user={user}
        text="Ahora mismo no tienes cuenta: tus gustos y favoritos se guardan solo en este navegador. Crea una cuenta (se queda con todo lo que ya has guardado) o inicia sesión para tener contraseña, ajustes y tus datos en cualquier dispositivo."
      />
    );
  }
  const settings = await apiGet<{ learnFromLikes: boolean }>("/me/settings");
  return <Ajustes user={user} learnFromLikes={settings?.learnFromLikes ?? true} />;
}

export default function AjustesPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Ajustes" subtitle="Tu cuenta, tus gustos importados y tu privacidad." />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
