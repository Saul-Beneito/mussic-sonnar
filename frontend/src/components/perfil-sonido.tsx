import type { ReactNode } from "react";
import type { SoundProfile } from "@/lib/types";

const bars = [
  { key: "energy", label: "Energía", low: "Tranquilo", high: "Intenso" },
  { key: "valence", label: "Ánimo", low: "Melancólico", high: "Alegre" },
  { key: "danceability", label: "Ritmo para bailar", low: "Poco", high: "Mucho" },
  { key: "acousticness", label: "Acústico", low: "Eléctrico", high: "Acústico" },
] as const;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Cómo suena un artista (o tus artistas): barras de 0 a 100 y tempo
export function PerfilSonido({ sound, description, note, children }: { sound: SoundProfile; description: string | null; note?: string; children?: ReactNode }) {
  return (
    <div className="space-y-5 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      {description && <p className="text-lg font-medium tracking-tight">{capital(description)}</p>}
      {bars.map(({ key, label, low, high }) => {
        const value = Math.round(sound[key] * 100);
        return (
          <div key={key}>
            <div className="flex justify-between text-sm">
              <span>{label}</span>
              <span className="text-muted tabular-nums">{value}</span>
            </div>
            <div role="img" aria-label={`${label}: ${value} de 100`} className="mt-1.5 h-1.5 rounded-full bg-line">
              <div className="h-full rounded-full bg-gradient-to-r from-accent-strong to-accent-soft" style={{ width: `${value}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-muted" aria-hidden="true">
              <span>{low}</span>
              <span>{high}</span>
            </div>
          </div>
        );
      })}
      <p className="flex justify-between border-t border-line pt-4 text-sm">
        <span>Tempo habitual</span>
        <span className="text-muted tabular-nums">{Math.round(sound.tempo)} BPM</span>
      </p>
      {children}
      {note && <p className="text-xs text-muted">{note}</p>}
    </div>
  );
}

export function PerfilSonidoCargando() {
  return <div className="h-72 animate-pulse rounded-2xl bg-surface" />;
}
