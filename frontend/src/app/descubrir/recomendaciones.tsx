"use client";

import { Fragment, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BotonGuardar } from "@/components/boton-guardar";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { Tabs } from "@/components/tabs";
import { ArtistTile } from "@/components/ui";
import { itemKey, type Mode, type Recommendation } from "@/lib/types";

const modes: { id: Mode; label: string; description: string }[] = [
  { id: "parecidos", label: "Parecidos", description: "Artistas muy cercanos a lo que ya te gusta." },
  { id: "descubrimiento", label: "Descubrimiento", description: "Equilibrio entre tus gustos y artistas menos conocidos." },
  { id: "fuera", label: "Fuera de mi zona", description: "Estilos vecinos que todavía no están en tu perfil." },
];

export function Recomendaciones({
  data,
  defaultMode,
  favoriteIds,
  title,
  live = false,
}: {
  data: Record<Mode, Recommendation[]>;
  defaultMode: Mode;
  favoriteIds: Record<string, string>;
  title: string;
  // Aún están llegando
  live?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(defaultMode);
  const current = modes.find((m) => m.id === mode)!;
  const list = data[mode];

  return (
    <div>
      {/* El modo va encima del título: decide qué artistas salen debajo */}
      <Tabs label="Modo de recomendación" tabs={modes} value={mode} onChange={setMode} />
      <h2 className="mt-6 text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-muted">{current.description}</p>
      <AnimatePresence mode="wait">
        <motion.div
          key={mode}
          role="tabpanel"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25 }}
          className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3"
        >
          {!live && list.length === 0 && <p className="text-muted">No hay recomendaciones en este modo todavía. Añade más artistas o géneros a tus gustos.</p>}
          {list.map((rec) => (
          <Fragment key={rec.name}>
            <ArtistTile
              name={rec.name}
              subtitle={rec.reason}
              badge={`${rec.score}% afinidad`}
              action={<BotonGuardar list="favorites" kind="ARTIST" name={rec.name} savedId={favoriteIds[itemKey(rec.name)] ?? null} loggedIn size="sm" />}
            />
            <SugerenciasTras kind="ARTIST" name={rec.name} />
          </Fragment>
          ))}
          {live && Array.from({ length: list.length === 0 ? 6 : 3 }, (_, i) => <div key={`hueco-${i}`} aria-hidden="true" className="aspect-[4/3] animate-pulse rounded-2xl bg-surface" />)}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
