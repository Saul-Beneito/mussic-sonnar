import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthLink } from "@/components/auth-form";

export const metadata: Metadata = { title: "Nueva contraseña" };

// Página a la que lleva el enlace del email de recuperación (?token=...)
async function Formulario({ searchParams }: { searchParams: PageProps<"/restablecer">["searchParams"] }) {
  const { token } = await searchParams;
  if (typeof token !== "string" || token.length < 10) {
    return (
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">Enlace no válido</h1>
          <p className="mt-3 text-muted">
            Este enlace está incompleto. <AuthLink href="/recuperar">Pide uno nuevo</AuthLink>.
          </p>
        </div>
      </main>
    );
  }
  return (
    <AuthForm
      title="Nueva contraseña"
      subtitle="Elige una contraseña nueva para tu cuenta. Se cerrarán las sesiones abiertas."
      submitLabel="Guardar contraseña"
      endpoint="/auth/reset"
      extraBody={{ token }}
      successMessage={
        <>
          Contraseña cambiada. <AuthLink href="/login">Inicia sesión</AuthLink> con la nueva.
        </>
      }
      fields={[{ name: "password", label: "Contraseña nueva", type: "password", autoComplete: "new-password", hint: "Al menos 8 caracteres." }]}
      footer={<AuthLink href="/recuperar">Pedir otro enlace</AuthLink>}
    />
  );
}

export default function RestablecerPage({ searchParams }: PageProps<"/restablecer">) {
  return (
    <Suspense>
      <Formulario searchParams={searchParams} />
    </Suspense>
  );
}
