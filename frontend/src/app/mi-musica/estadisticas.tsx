import Link from "next/link";
import { SectionTitle } from "@/components/ui";
import { apiGet } from "@/lib/api-server";
import { genreHref, genreLabel } from "@/lib/genres";
import { artistHref, type Criterion, type Stats } from "@/lib/types";
import { Evolucion } from "./evolucion";

const MODE_LABEL = { parecidos: "Parecidos", descubrimiento: "Descubrimiento", fuera: "Fuera de mi zona" } as const;
const CRITERION: Record<Criterion, { yes: string; no: string }> = {
  genero: { yes: "comparten tus géneros", no: "que compartan tus géneros" },
  musical: { yes: "suenan parecido a lo que ya te gusta", no: "que suenen parecido a lo que ya te gusta" },
  relacionados: { yes: "están relacionados con varios de tus artistas", no: "que estén relacionados con varios de tus artistas" },
  descubrimiento: { yes: "son poco conocidos o nuevos para ti", no: "que sean poco conocidos o nuevos para ti" },
};
const pct = (n: number) => `${Math.round(n * 100)} %`;

export async function Estadisticas() {
  const s = await apiGet<Stats>("/me/stats", 30000);
  if (!s) return <p className="mt-14 text-sm text-muted">No se han podido cargar tus estadísticas ahora mismo. Prueba de nuevo en un momento.</p>;

  const tiles = [
    { value: String(s.recommended), label: "artistas que te hemos recomendado" },
    { value: String(s.discoveredTotal), label: "descubiertos: te los recomendamos y te gustaron" },
    { value: s.emergingShare === null ? "—" : pct(s.emergingShare), label: "de lo descubierto es emergente" },
    { value: `${s.likes} / ${s.dislikes}`, label: "me gusta / no me gusta" },
  ];
  const modes = s.modes.filter((m) => m.likes + m.dislikes >= 3);

  return (
    <>
      <section className="mt-14">
        <SectionTitle>Tus estadísticas</SectionTitle>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.label} className="flex flex-col rounded-2xl border border-line bg-surface p-5">
              <dt className="text-sm text-muted">{t.label}</dt>
              <dd className="order-first text-3xl font-semibold tracking-tight">{t.value}</dd>
            </div>
          ))}
        </dl>
        {s.discovered.length > 0 && (
          <p className="mt-4 text-sm text-foreground/85">
            Lo último que has descubierto:{" "}
            {s.discovered.map((d, i) => (
              <span key={d.name}>
                {i > 0 && ", "}
                <Link href={artistHref(d.name)} className="text-accent-soft hover:underline">
                  {d.name}
                </Link>
              </span>
            ))}
            .
          </p>
        )}
        {modes.length > 0 && (
          <p className="mt-2 text-sm text-foreground/85">
            Aciertos por modo:{" "}
            {modes.map((m, i) => (
              <span key={m.mode}>
                {i > 0 && " · "}
                {MODE_LABEL[m.mode]} {pct(m.likes / (m.likes + m.dislikes))} <span className="text-muted">({m.likes + m.dislikes} opiniones)</span>
              </span>
            ))}
          </p>
        )}
      </section>

      <div className="mt-14 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.4fr]">
        <section>
          <SectionTitle>Tus géneros</SectionTitle>
          {s.genres.length === 0 ? <p className="text-sm text-muted">Añade artistas o géneros a tus gustos y aquí verás el reparto.</p> : <Generos genres={s.genres} />}
        </section>
        <section>
          <SectionTitle>Evolución de tus gustos</SectionTitle>
          {s.evolution.periods.length < 2 ? (
            <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
              La evolución se verá a partir de la segunda semana: compara los gustos y favoritos que tenías con los que vas añadiendo.
            </p>
          ) : (
            <Evolucion data={s.evolution} />
          )}
        </section>
      </div>

      <section className="mt-14">
        <SectionTitle>Lo que hemos aprendido de ti</SectionTitle>
        <div className="max-w-2xl rounded-2xl border border-line bg-surface p-5 text-sm sm:p-6">
          <Aprendido learning={s.learning} />
        </div>
      </section>
    </>
  );
}

// Barras horizontales de un solo color: la longitud es el peso de cada género
function Generos({ genres }: { genres: Stats["genres"] }) {
  const max = genres[0].share;
  return (
    <ul className="space-y-3 rounded-2xl border border-line bg-surface p-5">
      {genres.map((g) => (
        <li key={g.tag} title={`${genreLabel(g.tag)}: ${pct(g.share)}`}>
          <div className="flex justify-between gap-3 text-sm">
            <Link href={genreHref(g.tag)} className="truncate capitalize hover:text-accent-soft">
              {genreLabel(g.tag)}
            </Link>
            <span className="text-muted tabular-nums">{pct(g.share)}</span>
          </div>
          <div className="mt-1.5 h-2 rounded-r bg-line">
            <div className="h-full rounded-r bg-accent" style={{ width: `${(g.share / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Aprendido({ learning: l }: { learning: Stats["learning"] }) {
  if (!l.enabled) {
    return (
      <p>
        Tus favoritos no cambian tus recomendaciones porque lo tienes apagado en{" "}
        <Link href="/ajustes" className="text-accent-soft hover:underline">
          Ajustes
        </Link>
        .
      </p>
    );
  }
  if (!l.active) {
    return (
      <p>
        {l.missing > 0
          ? `Da a ❤ o a 👎 en lo que te recomendamos: con ${l.missing} ${l.missing === 1 ? "opinión más" : "opiniones más"} empezaremos a ajustar tus recomendaciones.`
          : "Todavía no hay bastante con qué comparar. Sigue dando tu opinión en lo que te recomendamos."}
      </p>
    );
  }
  return (
    <>
      <p>
        Con tus {l.likes} me gusta y {l.dislikes} no me gusta en recomendaciones hemos ajustado lo que más cuenta para ti.
      </p>
      <ul className="mt-3 space-y-1.5">
        {l.best && <li>▲ Te aciertan más los artistas que {CRITERION[l.best].yes}: ahora cuenta más.</li>}
        {l.worst && <li>▼ Te importa menos {CRITERION[l.worst].no}: ahora cuenta menos.</li>}
        {!l.best && !l.worst && <li>De momento te funciona igual de bien todo, así que no hemos cambiado nada.</li>}
      </ul>
    </>
  );
}
