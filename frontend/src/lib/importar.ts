// Importar gustos: lee en el propio navegador los archivos de Spotify, Apple Music y YouTube Music, las
// playlists en CSV y las listas pegadas. Los archivos no se suben: solo los artistas y canciones que el
// usuario elige después y, si lo marca, cuántas veces ha escuchado cada canción.

import { MAX_FILE, decodeText, listZip, type ImportResult, type Listen } from "./importar-comun";
import { fileKind, readMusicFiles, type MusicFile, type Service } from "./importar-servicios";

export { DEFAULT_ARTISTS, DEFAULT_TRACKS, MAX_LINES, MAX_LISTENS, MAX_TASTES, IMPORT_BATCH, type ImportItem, type ImportResult, type Listen } from "./importar-comun";
export type { Service } from "./importar-servicios";

const MAX_NESTED = 3;

// Abre solo los archivos de música de un .zip (y de los .zip que lleve dentro, como los de Apple)
async function openZip(zip: Blob, depth = 0): Promise<MusicFile[]> {
  const entries = (await listZip(zip)).map((e) => ({ ...e, kind: fileKind(e.path) })).filter((e) => e.kind !== null);
  // De los historiales repetidos solo se abre el más completo (los otros pueden ser enormes)
  const kinds = new Set(entries.map((e) => e.kind));
  const out: MusicFile[] = [];
  for (const e of entries) {
    if (e.kind === "spotify-history" && kinds.has("spotify-extended")) continue;
    if ((e.kind === "apple-activity" || e.kind === "apple-plays") && kinds.has("apple-daily")) continue;
    if (e.kind === "zip") {
      if (depth < MAX_NESTED) out.push(...(await openZip(new Blob([await e.read()]), depth + 1)));
    } else out.push({ path: e.path, text: decodeText(await e.read()) });
  }
  return out;
}

export async function readImportFiles(files: File[]): Promise<ImportResult & { service: Service }> {
  if (files.some((f) => f.size > MAX_FILE * 2)) throw new Error("El archivo es demasiado grande. Pide la copia solo con los datos de música.");
  const found: MusicFile[] = [];
  let hadZip = false;
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      hadZip = true;
      found.push(...(await openZip(f)));
    } else if (/\.(json|csv|txt|tsv|xml|html)$/i.test(f.name)) {
      found.push({ path: f.name, text: decodeText(new Uint8Array(await f.arrayBuffer())) });
    } else {
      throw new Error(`No sabemos leer ${f.name}. Sirven archivos .zip, .json, .csv, .txt, .xml y .html.`);
    }
  }
  if (found.length === 0) {
    throw new Error("En ese .zip no hay datos de música que sepamos leer. Comprueba que es la copia de Spotify, Apple o Google y que la pediste con la música incluida.");
  }
  const { tally, service } = readMusicFiles(found);
  const result = tally.result();
  if (result.artists.length === 0) {
    throw new Error(
      hadZip || found.some((f) => fileKind(f.path) !== null)
        ? "Esos archivos no tienen canciones o escuchas."
        : "No reconocemos ese archivo. Comprueba que es de música y que tiene una columna con el artista o una canción por línea («Artista - Canción»).",
    );
  }
  return { ...result, service };
}

// Lista pegada: una línea por artista o canción, sin numeración ni repetidos
export function parseLines(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:\d{1,3}[.)]\s+|[-*•]\s+)/, "").trim())
    .filter((l) => {
      const k = l.toLowerCase();
      if (!l || l.length > 300 || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

// El servidor admite 100 KB y 500 canciones por petición
export function listenBatches(listens: Listen[], maxItems = 500, maxBytes = 80_000): Listen[][] {
  const bytes = new TextEncoder();
  const out: Listen[][] = [];
  let size = Infinity;
  for (const l of listens) {
    const n = bytes.encode(JSON.stringify(l)).length + 1;
    if (size + n > maxBytes || out[out.length - 1].length >= maxItems) {
      out.push([]);
      size = 0;
    }
    out[out.length - 1].push(l);
    size += n;
  }
  return out;
}
