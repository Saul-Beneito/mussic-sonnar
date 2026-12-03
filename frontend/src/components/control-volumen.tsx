"use client";

import { useEffect, useRef, useState } from "react";
import { loadVolume, setVolume, toggleMute, useVolume } from "./boton-preview";

function Icono({ level }: { level: number }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" fillOpacity="0.15" />
      {level === 0 ? (
        <path d="m16 9.5 5 5m0-5-5 5" />
      ) : (
        <>
          <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5" />
          {level > 0.5 && <path d="M18 7a7 7 0 0 1 0 10" />}
        </>
      )}
    </svg>
  );
}

function Barra({ value, className = "" }: { value: number; className?: string }) {
  const pct = Math.round(value * 100);
  return (
    <input
      type="range"
      min={0}
      max={100}
      step={1}
      value={pct}
      onChange={(e) => setVolume(Number(e.target.value) / 100)}
      aria-label="Volumen"
      aria-valuetext={`${pct} %`}
      className={`h-1.5 cursor-pointer appearance-none rounded-full accent-accent ${className}`}
      style={{ background: `linear-gradient(to right, var(--color-accent) ${pct}%, var(--color-line) ${pct}%)` }}
    />
  );
}

const button = "grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-accent/12 hover:text-foreground";

// Volumen de los fragmentos de canciones. En pantallas grandes la barra está siempre a la vista;
// en las pequeñas sale al pulsar el altavoz.
export function ControlVolumen() {
  const { volume, muted } = useVolume();
  const level = muted ? 0 : volume;
  const muteLabel = level === 0 ? "Quitar silencio" : "Silenciar";
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => loadVolume(), []);

  // La barra desplegada se cierra al pulsar fuera o con Escape
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative flex items-center gap-1">
      {/* Pantalla grande: silenciar + barra */}
      <button type="button" onClick={toggleMute} aria-label={muteLabel} title={muteLabel} className={`${button} hidden xl:grid`}>
        <Icono level={level} />
      </button>
      <Barra value={level} className="hidden w-20 xl:block" />

      {/* Pantalla pequeña: el altavoz abre la barra */}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Volumen" aria-expanded={open} title="Volumen" className={`${button} xl:hidden`}>
        <Icono level={level} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-50 mt-2 flex items-center gap-2 rounded-xl border border-line bg-surface p-2 pr-4 shadow-xl xl:hidden">
          <button type="button" onClick={toggleMute} aria-label={muteLabel} className={button}>
            <Icono level={level} />
          </button>
          <Barra value={level} className="w-32" />
        </div>
      )}
    </div>
  );
}
