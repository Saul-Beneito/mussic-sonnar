import Link from "next/link";
import type { User } from "@/lib/types";

// Recordatorio para los invitados: lo que guardan vale solo en este navegador.
export function GuestBanner({ user, text, className = "" }: { user: User | null; text?: string; className?: string }) {
  if (!user?.isGuest) return null;
  return (
    <aside className={`flex flex-col gap-4 rounded-2xl border border-accent/40 bg-accent/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between ${className}`}>
      <p className="text-sm text-foreground/90">
        <strong className="font-semibold">Estás como invitado.</strong>{" "}
        {text ??
          "Tus gustos se guardan solo en este navegador. Crea una cuenta o inicia sesión para no perderlos y para que tus recomendaciones se vayan actualizando con lo que escuchas y guardas."}
      </p>
      <div className="flex shrink-0 gap-2">
        <Link href="/registro" className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white hover:bg-accent-strong">
          Crear cuenta
        </Link>
        <Link href="/login" className="rounded-full border border-line px-5 py-2 text-sm hover:border-accent/60">
          Iniciar sesión
        </Link>
      </div>
    </aside>
  );
}
