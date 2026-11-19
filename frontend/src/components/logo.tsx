import Link from "next/link";
import { useId } from "react";

// Símbolo de Mussic Sonnar: un anillo de sonar con una onda de sonido dentro.
// Las mismas formas están en app/icon.svg (favicon) y public/logo*.svg.
const BARS = [
  { x: 17, h: 10 },
  { x: 22.5, h: 20 },
  { x: 28, h: 30 },
  { x: 33.5, h: 22 },
  { x: 39, h: 34 },
  { x: 44.5, h: 18 },
  { x: 50, h: 10 },
];

export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="64" x2="64" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7c3aed" />
          <stop offset="1" stopColor="#c4b2ff" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="none" stroke={`url(#${id}-g)`} strokeWidth="3.5" />
      <circle cx="32" cy="32" r="22.5" fill="none" stroke="#8b5cf6" strokeOpacity="0.35" strokeWidth="1.5" />
      <g fill={`url(#${id}-g)`}>
        {BARS.map((b) => (
          <rect key={b.x} x={b.x - 1.75} y={32 - b.h / 2} width="3.5" height={b.h} rx="1.75" />
        ))}
      </g>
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
