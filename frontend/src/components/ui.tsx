import Link from "next/link";
import type { ReactNode } from "react";
import { ArtistImage } from "./artist-image";
import { artistHref } from "@/lib/types";

export function DemoBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Datos de prueba: se sustituyen por datos reales en las próximas fases"
      className={`inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-[11px] font-medium tracking-wider text-accent-soft uppercase ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
      Demo
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  children,
  demo = true,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
  demo?: boolean;
}) {
  return (
    <header className="pt-10 pb-6 sm:pt-14">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        {demo && <DemoBadge />}
      </div>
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
            <span className="absolute top-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-accent-soft backdrop-blur">{badge}</span>
          )}
        </div>
        <div className="p-4">
          <h3 className="truncate text-lg font-semibold tracking-tight">{name}</h3>
          <p className="mt-1 line-clamp-4 text-sm text-muted">{subtitle ?? "Artista"}</p>
        </div>
      </Link>
      {/* Debajo del texto, para que los botones no lo tapen */}
      {action && <div className="mt-auto flex justify-end px-3 pb-3">{action}</div>}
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
