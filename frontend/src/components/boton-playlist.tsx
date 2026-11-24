"use client";

// Abre el cuadro "Añadir a una playlist" (dialogo-playlist.tsx, uno solo para toda la web)

export const PLAYLIST_EVENT = "mussic:playlist";
export interface PlaylistDetail {
  name: string;
  artist: string;
}

export function BotonPlaylist({ name, artist, size = "sm", className = "" }: { name: string; artist: string; size?: "sm" | "md"; className?: string }) {
  const label = `Añadir «${name}» a una playlist`;
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      title={label}
      onClick={() => window.dispatchEvent(new CustomEvent<PlaylistDetail>(PLAYLIST_EVENT, { detail: { name, artist } }))}
      className={`${size === "sm" ? "h-8 w-8" : "h-10 w-10"} shrink-0 place-items-center rounded-full border border-line bg-black/40 text-muted backdrop-blur transition hover:border-accent/60 hover:text-foreground ${className || "grid"}`}
    >
      <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
        <path d="M4 7h11M4 12h7M4 17h7M17 12v8M13 16h8" />
      </svg>
    </button>
  );
}
