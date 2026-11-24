"use client";

import { useState } from "react";
import { genreLabel } from "@/lib/genres";
import type { Stats } from "@/lib/types";

// Colores comprobados para daltonismo y contraste sobre el fondo de las tarjetas (#110f18), en orden fijo.
// "Otros" va siempre en gris.
const COLORS = ["#8f63f7", "#189a8b", "#cc800c", "#dc4e98"];
const OTHERS = "#6b6878";
const LINES = [
  { key: "energy", label: "Energía", color: COLORS[0] },
  { key: "valence", label: "Ánimo", color: COLORS[1] },
] as const;

const dayFmt = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("es", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("es", { month: "long", year: "numeric", timeZone: "UTC" });
const pct = (n: number) => `${Math.round(n * 100)} %`;

export function Evolucion({ data }: { data: Stats["evolution"] }) {
  const [selected, setSelected] = useState(data.periods.length - 1);
  const { series, periods, unit } = data;
  const color = (s: string) => (s === "otros" ? OTHERS : COLORS[series.indexOf(s)]);
  const name = (s: string) => (s === "otros" ? "Otros" : genreLabel(s));
  const short = (start: string) => (unit === "week" ? dayFmt : monthFmt).format(new Date(`${start}T00:00:00Z`));
  const long = (start: string) => (unit === "week" ? `Semana del ${short(start)}` : monthLong.format(new Date(`${start}T00:00:00Z`)));
  const current = periods[Math.min(selected, periods.length - 1)];
  const hasSound = periods.filter((p) => p.energy !== null).length >= 2;

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {series.map((s) => (
          <li key={s} className="flex items-center gap-2 capitalize">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color(s) }} />
            {name(s)}
          </li>
        ))}
      </ul>

      {/* Cada columna es un botón: al pasar, enfocar o tocar se ven sus valores debajo */}
      <div role="group" aria-label={`Reparto de géneros por ${unit === "week" ? "semana" : "mes"}`} className="mt-5 flex items-end gap-1">
        {periods.map((p, i) => (
          <button
            key={p.start}
            type="button"
            aria-pressed={i === selected}
            aria-label={`${long(p.start)}: ${series.map((s) => `${name(s)} ${pct(p.shares[s] ?? 0)}`).join(", ")}`}
            onMouseEnter={() => setSelected(i)}
            onFocus={() => setSelected(i)}
            onClick={() => setSelected(i)}
            className="group flex min-w-0 flex-1 flex-col items-center gap-2 rounded-lg py-1"
          >
            <span className={`flex h-44 w-6 max-w-full flex-col-reverse gap-0.5 overflow-hidden rounded-t transition-opacity ${i === selected ? "" : "opacity-60 group-hover:opacity-100"}`}>
              {series.map((s) => {
                const v = p.shares[s] ?? 0;
                return v > 0 ? <span key={s} style={{ flexGrow: v, flexBasis: 0, background: color(s) }} /> : null;
              })}
            </span>
            <span className={`w-full truncate text-center text-[11px] ${i === selected ? "text-foreground" : "text-muted"}`}>{short(p.start)}</span>
          </button>
        ))}
      </div>

      <div aria-live="polite" className="mt-4 rounded-xl border border-line px-4 py-3 text-sm">
        <p className="text-xs text-muted first-letter:uppercase">{long(current.start)}</p>
        <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
          {series.map((s) => (
            <li key={s} className="flex items-center gap-2">
              <span className="h-0.5 w-3" style={{ background: color(s) }} />
              <strong className="font-semibold tabular-nums">{pct(current.shares[s] ?? 0)}</strong>
              <span className="text-muted capitalize">{name(s)}</span>
            </li>
          ))}
        </ul>
      </div>

      {hasSound && <Sonido periods={periods} selected={selected} onSelect={setSelected} />}

      <details className="mt-5">
        <summary className="cursor-pointer text-sm text-accent-soft">Ver como tabla</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-muted">
                <th scope="col" className="py-1 pr-4 font-normal">
                  {unit === "week" ? "Semana" : "Mes"}
                </th>
                {series.map((s) => (
                  <th key={s} scope="col" className="py-1 pr-4 font-normal capitalize">
                    {name(s)}
                  </th>
                ))}
                {hasSound && LINES.map((l) => <th key={l.key} scope="col" className="py-1 pr-4 font-normal">{l.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.start} className="border-t border-line">
                  <th scope="row" className="py-1 pr-4 font-normal whitespace-nowrap">
                    {short(p.start)}
                  </th>
                  {series.map((s) => (
                    <td key={s} className="py-1 pr-4 tabular-nums">
                      {pct(p.shares[s] ?? 0)}
                    </td>
                  ))}
                  {hasSound && LINES.map((l) => <td key={l.key} className="py-1 pr-4 tabular-nums">{p[l.key] === null ? "—" : Math.round(p[l.key]! * 100)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="mt-4 text-xs text-muted">Cada columna es el reparto de los gustos y favoritos que tienes ahora y ya tenías entonces. Lo que quitas deja de contar.</p>
    </div>
  );
}

// Cómo cambia el sonido: dos líneas en la misma escala, de 0 a 100
function Sonido({ periods, selected, onSelect }: { periods: Stats["evolution"]["periods"]; selected: number; onSelect: (i: number) => void }) {
  const W = 600;
  const H = 120;
  const x = (i: number) => ((i + 0.5) / periods.length) * W;
  const y = (v: number) => H - 6 - v * (H - 12);
  const current = periods[selected];
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-sm">
        <p className="font-medium">Cómo cambia tu sonido</p>
        <ul className="flex gap-5">
          {LINES.map((l) => (
            <li key={l.key} className="flex items-center gap-2">
              <span className="h-0.5 w-4" style={{ background: l.color }} />
              <span className="text-muted">{l.label}</span>
              <strong className="font-semibold tabular-nums">{current[l.key] === null ? "—" : Math.round(current[l.key]! * 100)}</strong>
            </li>
          ))}
        </ul>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label="Energía y ánimo de tus artistas a lo largo del tiempo, de 0 a 100">
        {[0, 0.5, 1].map((v) => (
          <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
        ))}
        <line x1={x(selected)} x2={x(selected)} y1="0" y2={H} stroke="var(--muted)" strokeOpacity="0.5" strokeWidth="1" />
        {LINES.map((l) => {
          const pts = periods.flatMap((p, i) => (p[l.key] === null ? [] : [[x(i), y(p[l.key]!)] as const]));
          return (
            <g key={l.key}>
              <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              {current[l.key] !== null && <circle cx={x(selected)} cy={y(current[l.key]!)} r="5" fill={l.color} stroke="var(--surface)" strokeWidth="2" />}
            </g>
          );
        })}
        {periods.map((p, i) => (
          <rect key={p.start} x={(i / periods.length) * W} y="0" width={W / periods.length} height={H} fill="transparent" onMouseEnter={() => onSelect(i)} onClick={() => onSelect(i)} />
        ))}
      </svg>
    </div>
  );
}
