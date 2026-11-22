import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthLink } from "@/components/auth-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegistroPage() {
  return (
    <Suspense>
      <AuthForm
        title="Crear cuenta"
        subtitle="Guarda tus gustos y tus favoritos para recibir recomendaciones."
        submitLabel="Crear cuenta"
        endpoint="/auth/register"
        redirectTo="/mi-musica"
        fields={[
          { name: "name", label: "Nombre", type: "text", autoComplete: "name", required: false },
          { name: "email", label: "Email", type: "email", autoComplete: "email" },
          { name: "password", label: "Contraseña", type: "password", autoComplete: "new-password", hint: "Al menos 8 caracteres." },
        ]}
        footer={
          <>
            ¿Ya tienes cuenta? <AuthLink href="/login">Iniciar sesión</AuthLink>
          </>
        }
      />
    </Suspense>
  );
}
