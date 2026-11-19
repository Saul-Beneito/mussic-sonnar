import Link from "next/link";
import { useId } from "react";

// Símbolo de Mussic Sonnar: un vinilo con surcos y el brazo del tocadiscos con la aguja apoyada.
// Las mismas formas están en app/icon.svg (favicon) y public/logo*.svg.
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const g = `url(#${id}-g)`;
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="64" x2="64" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7c3aed" />
          <stop offset="1" stopColor="#c4b2ff" />
        </linearGradient>
      </defs>
      {/* Disco */}
      <circle cx="28" cy="35" r="26" fill="#120e1c" stroke={g} strokeWidth="3" />
      {/* Surcos */}
      <g fill="none" stroke="#8b5cf6" strokeWidth="0.9">
        <circle cx="28" cy="35" r="21" strokeOpacity="0.45" />
        <circle cx="28" cy="35" r="17" strokeOpacity="0.35" />
        <circle cx="28" cy="35" r="13" strokeOpacity="0.25" />
      </g>
      {/* Brillo */}
      <path d="M11 24 A21 21 0 0 1 22 15" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="1.6" strokeLinecap="round" />
      {/* Etiqueta central */}
      <circle cx="28" cy="35" r="8" fill={g} />
      <circle cx="28" cy="35" r="1.8" fill="#07060b" />
      {/* Brazo y aguja */}
      <circle cx="55" cy="8" r="4.5" fill="#07060b" stroke={g} strokeWidth="2.2" />
      <path d="M55 8 L54 30 L44.5 43" fill="none" stroke="#c4b2ff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="40.5" y="41.5" width="7" height="4.6" rx="1.2" fill="#c4b2ff" transform="rotate(-54 44 43.8)" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Mussic Sonnar, inicio">
      <LogoMark />
      <span className="text-[17px] leading-none tracking-tight">
        <span className="font-semibold">Mussic</span> <span className="font-normal text-accent-soft">Sonnar</span>
      </span>
    </Link>
  );
}
