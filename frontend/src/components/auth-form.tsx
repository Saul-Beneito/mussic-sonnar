"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import { importPendingTest } from "@/lib/test-storage";
import { olvidarSesion } from "./boton-guardar";
import { Logo } from "./logo";
import { inputClass } from "./ui";

export interface Field {
  name: string;
  label: string;
  type: "text" | "email" | "password";
  autoComplete: string;
  required?: boolean;
  hint?: string;
}

// Solo se permite volver a rutas de la propia web (evita redirecciones a otros sitios)
export function safeNext(next: string | null, fallback: string) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

// Formulario de cuenta conectado al backend. Envía los campos como JSON a `endpoint`.
// Si hay `redirectTo`, al terminar va ahí (o a ?next=); si no, muestra `successMessage`.
export function AuthForm({
  title,
  subtitle,
  fields,
  submitLabel,
  endpoint,
  extraBody,
  redirectTo,
  successMessage,
  footer,
  extra,
}: {
  title: string;
  subtitle: string;
  fields: Field[];
  submitLabel: string;
  endpoint: string;
  extraBody?: Record<string, string>;
  redirectTo?: string;
  successMessage?: ReactNode;
  footer: ReactNode;
  extra?: ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body: Record<string, string> = { ...extraBody };
    new FormData(e.currentTarget).forEach((v, k) => {
      if (typeof v === "string" && v !== "") body[k] = v;
    });
    try {
      await api(endpoint, { body });
      // Si hizo el test sin cuenta en este navegador, se sube ahora a su perfil
      if (endpoint === "/auth/login" || endpoint === "/auth/register") await importPendingTest();
      olvidarSesion();
      if (redirectTo) {
        router.push(safeNext(params.get("next"), redirectTo));
        router.refresh();
      } else {
        setDone(true);
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <Logo />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted">{subtitle}</p>
        {done ? (
          <div role="status" className="mt-8 rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
            {successMessage}
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate={false}>
            {fields.map((f) => (
              <div key={f.name}>
                <label htmlFor={f.name} className="mb-1.5 block text-sm">
                  {f.label}
                  {f.required === false && <span className="text-muted"> (opcional)</span>}
                </label>
                <input
                  id={f.name}
                  name={f.name}
                  type={f.type}
                  autoComplete={f.autoComplete}
                  required={f.required !== false}
                  minLength={f.autoComplete === "new-password" ? 8 : undefined}
                  className={inputClass}
                />
                {f.hint && <p className="mt-1.5 text-xs text-muted">{f.hint}</p>}
              </div>
            ))}
            {extra}
            {error && (
              <p role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-200">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-accent py-3 text-sm font-medium text-white transition hover:bg-accent-strong disabled:opacity-60"
            >
              {busy ? "Un momento…" : submitLabel}
            </button>
          </form>
        )}
        <div className="mt-8 text-center text-sm text-muted">{footer}</div>
      </div>
    </main>
  );
}

export function AuthLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-accent-soft hover:underline">
      {children}
    </Link>
  );
}
