import Link from "next/link";
import type { ReactNode } from "react";
import { ArtistImage } from "./artist-image";
import { artistHref } from "@/lib/types";

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <header className="pt-10 pb-6 sm:pt-14">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      {subtitle && <p className="mt-3 max-w-xl text-muted">{subtitle}</p>}
      {children}
    </header>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 className="text-xs font-medium tracking-[0.14em] text-muted uppercase">{children}</h2>
      {action}
    </div>
  );
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "ghost" }) {
  const styles =
    variant === "primary"
      ? "bg-accent text-white hover:bg-accent-strong shadow-[0_8px_30px_-8px] shadow-accent/60"
      : "border border-line text-foreground hover:border-accent/60";
  return (
    <Link href={href} className={`inline-flex items-center justify-center rounded-xl px-7 py-3 text-sm font-medium transition ${styles}`}>
      {children}
    </Link>
  );
}

export const inputClass =
  "w-full rounded-xl border border-line bg-surface/80 px-4 py-3 text-sm text-foreground placeholder:text-muted/70 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30";

// Tarjeta de un artista: su foto o, si no hay, una portada generada a partir del nombre.
export function ArtistTile({ name, subtitle, action, badge }: { name: string; subtitle?: string; action?: ReactNode; badge?: string }) {
  return (
    <div data-tarjeta className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition duration-300 hover:-translate-y-1 hover:border-accent/50 hover:shadow-[0_12px_40px_-12px] hover:shadow-accent/40">
      <Link href={artistHref(name)} className="block">
        <div className="relative aspect-[4/3] overflow-hidden">
          <ArtistImage name={name} className="h-full w-full transition duration-500 group-hover:scale-105" />
          {badge && (
            <span className="absolute top-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-accent-soft backdrop-blur sm:top-3 sm:right-3 sm:px-2.5 sm:py-1 sm:text-xs">{badge}</span>
          )}
        </div>
        <div className="p-3 sm:p-4">
          <h3 className="truncate text-base font-semibold tracking-tight sm:text-lg">{name}</h3>
          <p className="mt-1 line-clamp-3 text-xs text-muted sm:line-clamp-4 sm:text-sm">{subtitle ?? "Artista"}</p>
        </div>
      </Link>
      {/* Debajo del texto, para que los botones no lo tapen */}
      {action && <div className="mt-auto flex justify-end px-2 pb-2 sm:px-3 sm:pb-3">{action}</div>}
    </div>
  );
}

// Aviso para las páginas que necesitan una cuenta.
export function LoginPrompt({ text, next, extra }: { text: string; next: string; extra?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <p className="max-w-lg text-foreground/90">{text}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <ButtonLink href={`/login?next=${encodeURIComponent(next)}`}>Iniciar sesión</ButtonLink>
        <ButtonLink href={`/registro?next=${encodeURIComponent(next)}`} variant="ghost">
          Crear cuenta
        </ButtonLink>
      </div>
      {extra}
    </div>
  );
}
