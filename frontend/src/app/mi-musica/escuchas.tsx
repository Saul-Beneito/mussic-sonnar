import Link from "next/link";
import { SectionTitle } from "@/components/ui";
import { getListens } from "@/lib/api-server";
import { SOURCE_LABEL, artistHref } from "@/lib/types";
import { BorrarEscuchas } from "./borrar-escuchas";

const link = "text-accent-soft hover:underline";
const num = (n: number) => n.toLocaleString("es");
const times = (n: number) => `${num(n)} ${n === 1 ? "vez" : "veces"}`;
const day = new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric" });

// Lo que el usuario quiso guardar al importar: cuántas veces ha escuchado cada canción
export async function Escuchas() {
  const data = await getListens();
  return (
    <section className="mt-14">
      <SectionTitle>Lo que más has escuchado</SectionTitle>
      {data === null ? (
        <p className="text-sm text-muted">No se han podido cargar tus escuchas ahora mismo. Prueba de nuevo en un momento.</p>
      ) : data.songs === 0 ? (
        <p className="max-w-2xl text-sm text-muted">
          Aún no hay escuchas.{" "}
          <Link href="/importar" className={link}>
            Importa tu historial
          </Link>{" "}
          y marca «Guardar también cuántas veces he escuchado cada canción».
        </p>
      ) : (
        <>
          <p className="max-w-2xl text-sm text-muted">
            {num(data.plays)} {data.plays === 1 ? "escucha" : "escuchas"} de {num(data.songs)} {data.songs === 1 ? "canción" : "canciones"}. De{" "}
            {data.sources.map((s) => `${SOURCE_LABEL[s.source]} (${day.format(new Date(s.updatedAt))})`).join(", ")}.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <h3 className="mb-3 text-sm font-medium">Canciones</h3>
              <ol className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {data.tracks.map((t, i) => (
                  <li key={`${t.artistName}-${t.name}`} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                    <span className="w-5 shrink-0 text-right text-muted tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {t.name}{" "}
                      <Link href={artistHref(t.artistName)} className="text-muted hover:text-accent-soft">
                        · {t.artistName}
                      </Link>
                    </span>
                    <span className="shrink-0 text-muted tabular-nums">{times(t.plays)}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h3 className="mb-3 text-sm font-medium">Artistas</h3>
              <ol className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {data.artists.map((a, i) => (
                  <li key={a.name} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                    <span className="w-5 shrink-0 text-right text-muted tabular-nums">{i + 1}</span>
                    <Link href={artistHref(a.name)} className="min-w-0 flex-1 truncate hover:text-accent-soft">
                      {a.name}
                    </Link>
                    <span className="shrink-0 text-muted tabular-nums">{times(a.plays)}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <BorrarEscuchas />
        </>
      )}
    </section>
  );
}
