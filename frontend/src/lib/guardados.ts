import { itemKey } from "./types";

// Lo que se ha guardado o quitado desde que se abrió la web. Lo comparten todos los corazones y "+": Next deja en
// memoria las páginas visitadas, así que al volver a Descubrir desde un artista su lista de favoritos ya es antigua.
// Lo que haya aquí manda sobre lo que trajo la página.

// likes: corazón de Explorar. Su id es el del gusto, y también queda en favoritos
export type SaveList = "favorites" | "tastes" | "likes";
// Está guardado, pero no se sabe su id (se marcó desde otra lista)
export const SIN_ID = "?";

const LISTAS = ["favorites", "tastes"] as const;
type Lista = (typeof LISTAS)[number];
const listaDe = (list: SaveList): Lista => (list === "favorites" ? "favorites" : "tastes");

export const claveDe = (kind: string, name: string, artistName?: string | null) => `${kind}|${itemKey(name, kind === "ARTIST" ? null : artistName)}`;

let cambios: ReadonlyMap<string, string | null> = new Map(); // lista + clave → id, o null si se ha quitado
const oyentes = new Set<() => void>();

function cambiar(f: (m: Map<string, string | null>) => void) {
  const m = new Map(cambios);
  f(m);
  cambios = m;
  oyentes.forEach((o) => o());
}

export function suscribir(o: () => void) {
  oyentes.add(o);
  return () => {
    oyentes.delete(o);
  };
}

// undefined: no se ha tocado y vale lo que diga la página
export const cambioDe = (list: SaveList, key: string) => cambios.get(`${listaDe(list)} ${key}`);

// Apunta que se ha guardado (`id`) o quitado (null)
export function apuntar(list: SaveList, key: string, id: string | null) {
  cambiar((m) => {
    m.set(`${listaDe(list)} ${key}`, id);
    if (list === "likes") m.set(`favorites ${key}`, id && SIN_ID);
  });
}

// Olvida lo apuntado: al cambiar de cuenta, o de gustos por otro lado (editor, importar, test)
export function olvidar(...listas: Lista[]) {
  const fuera = listas.length ? listas : LISTAS;
  cambiar((m) => {
    for (const k of m.keys()) if (fuera.some((l) => k.startsWith(`${l} `))) m.delete(k);
  });
}
