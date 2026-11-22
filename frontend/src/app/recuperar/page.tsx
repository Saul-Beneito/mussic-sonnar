import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthLink } from "@/components/auth-form";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function RecuperarPage() {
  return (
    <Suspense>
      <AuthForm
        title="Recuperar contraseña"
        subtitle="Te enviaremos un enlace para crear una nueva."
        submitLabel="Enviar enlace"
        endpoint="/auth/forgot"
        successMessage="Si el email está registrado, en unos minutos recibirás un enlace para restablecer la contraseña. Caduca en 1 hora."
        fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]}
        footer={<AuthLink href="/login">Volver a iniciar sesión</AuthLink>}
      />
    </Suspense>
  );
}
