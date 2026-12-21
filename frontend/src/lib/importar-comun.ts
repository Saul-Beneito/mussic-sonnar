// Piezas comunes para importar gustos: recuento, lector de .zip y de CSV. Todo en el navegador.

export interface ImportItem {
  kind: "ARTIST" | "TRACK" | "GENRE";
  name: string;
  artistName?: string;
  count: number;
}

// Una canción y cuántas veces se ha escuchado
export interface Listen {
  name: string;
  artistName: string;
  plays: number;
}

export interface ImportResult {
  artists: ImportItem[];
  tracks: ImportItem[];
  listens: Listen[];
}

// Gustos que caben en un perfil (tope de seguridad: en la práctica, sin límite)
export const MAX_TASTES = 10_000;
// De cada archivo se ofrecen como mucho estos de cada tipo (de más a menos escuchados)
export const MAX_ARTISTS = 1000;
export const MAX_TRACKS = 1000;
// Se guardan en tandas para no pasar del tamaño máximo de una petición
export const IMPORT_BATCH = 500;
// Los que salen marcados de entrada
export const DEFAULT_ARTISTS = 15;
export const DEFAULT_TRACKS = 10;
export const MAX_LINES = 60;
// Escuchas que se pueden guardar: las de las canciones más oídas
export const MAX_LISTENS = 2000;
const MAX_NAME = 200;

export const MIN_PLAY_MS = 30_000; // escuchas de menos de 30 s no cuentan
export const SAVED_TRACK = 10; // una canción guardada o con me gusta cuenta como 10 escuchas
export const SAVED_ARTIST = 20;
export const IN_LIBRARY = 3; // estar en una playlist o en la biblioteca
export const MAX_FILE = 400 * 1024 * 1024;

export type Json = Record<string, unknown>;
export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => typeof x === "object" && x !== null) : []);

// Para comparar rutas y cabeceras: sin tildes ni mayúsculas
export const plainText = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// "Artista - Canción" (así lo escriben Apple y muchos vídeos)
export function splitArtistTrack(text: string): [string, string] | null {
  const i = text.indexOf(" - ");
  return i > 0 ? [text.slice(0, i).trim(), text.slice(i + 3).trim()] : null;
}

// Suma puntos por artista y canción (sin distinguir mayúsculas) y, aparte, las escuchas de verdad: estar en la
// biblioteca o en una playlist da puntos, pero no es haberla oído.
export class Tally {
  private readonly artists = new Map<string, ImportItem>();
  private readonly tracks = new Map<string, ImportItem>();
  private readonly listens = new Map<string, Listen>();

  add(artist: string, track: string | null, weight: number, plays = 0) {
    if (!artist || /^(unknown artist|various artists|varios artistas|artista desconocido|release)$/i.test(artist)) return;
    this.bump(this.artists, artist.toLowerCase(), { kind: "ARTIST", name: artist, count: 0 }, weight);
    if (!track) return;
    const key = `${artist}::${track}`.toLowerCase();
    this.bump(this.tracks, key, { kind: "TRACK", name: track, artistName: artist, count: 0 }, weight);
    if (plays <= 0) return;
    const heard = this.listens.get(key) ?? { name: track, artistName: artist, plays: 0 };
    heard.plays += plays;
    this.listens.set(key, heard);
  }

  private bump(map: Map<string, ImportItem>, key: string, item: ImportItem, weight: number) {
    const cur = map.get(key) ?? item;
    cur.count += weight;
    map.set(key, cur);
  }

  result(): ImportResult {
    const top = (m: Map<string, ImportItem>, n: number) => [...m.values()].sort((a, b) => b.count - a.count).slice(0, n);
    const listens = [...this.listens.values()].filter((l) => l.name.length <= MAX_NAME && l.artistName.length <= MAX_NAME);
    return {
      artists: top(this.artists, MAX_ARTISTS),
      tracks: top(this.tracks, MAX_TRACKS),
      listens: listens.sort((a, b) => b.plays - a.plays).slice(0, MAX_LISTENS),
    };
  }
}

// Texto de un archivo, también si está en UTF-16 (los .txt que exporta Apple)
export function decodeText(data: Uint8Array<ArrayBuffer>): string {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder("utf-16be").decode(data);
  return new TextDecoder().decode(data); // quita también la marca de UTF-8
}

// ---- Lector de .zip mínimo (el navegador ya sabe descomprimir) ----

export interface ZipEntry {
  path: string;
  read: () => Promise<Uint8Array<ArrayBuffer>>;
}

const BAD_ZIP = "El archivo .zip está dañado o incompleto.";

async function inflate(data: Blob): Promise<Uint8Array<ArrayBuffer>> {
  try {
    const stream = data.stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new Error(BAD_ZIP);
  }
}

// Lista lo que hay dentro sin abrirlo: solo se descomprime lo que haga falta
export async function listZip(zip: Blob): Promise<ZipEntry[]> {
  // El índice está al final del archivo
  const tail = new DataView(await zip.slice(Math.max(0, zip.size - 65_557)).arrayBuffer());
  let end = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error(BAD_ZIP);
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  if (offset === 0xffffffff) throw new Error("El .zip es demasiado grande. Pide la copia solo con los datos de música.");
  if (offset + size > zip.size) throw new Error(BAD_ZIP);
  const dir = new DataView(await zip.slice(offset, offset + size).arrayBuffer());

  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= dir.byteLength; i++) {
    if (dir.getUint32(p, true) !== 0x02014b50) break;
    const method = dir.getUint16(p + 10, true);
    const packed = dir.getUint32(p + 20, true);
    const unpacked = dir.getUint32(p + 24, true);
    const nameLen = dir.getUint16(p + 28, true);
    const extraLen = dir.getUint16(p + 30, true);
    const commentLen = dir.getUint16(p + 32, true);
    const local = dir.getUint32(p + 42, true);
    const path = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (path.endsWith("/") || (method !== 0 && method !== 8)) continue;
    out.push({
      path,
      read: async () => {
        if (unpacked > MAX_FILE) throw new Error("El archivo es demasiado grande.");
        const head = new DataView(await zip.slice(local, local + 30).arrayBuffer());
        if (head.byteLength < 30) throw new Error(BAD_ZIP);
        const start = local + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const body = zip.slice(start, start + packed);
        return method === 8 ? inflate(body) : new Uint8Array(await body.arrayBuffer());
      },
    });
  }
  return out;
}

// ---- CSV (con coma, punto y coma o tabulador) ----

// Recorre las filas de una en una, sin guardarlas (hay archivos de Apple con cientos de miles)
export function eachCsvRow(src: string, onRow: (cells: string[]) => void) {
  const text = src.charCodeAt(0) === 0xfeff ? src.slice(1) : src;
  const eol = text.search(/[\r\n]/);
  const first = eol < 0 ? text : text.slice(0, eol);
  const sep = [",", ";", "\t"].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    cell = "";
    if (row.some((x) => x.trim())) onRow(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  if (cell || row.length) endRow();
}

// Cabeceras de un CSV, sin tildes ni mayúsculas
export function csvHeader(text: string): string[] {
  let head: string[] = [];
  const eol = text.search(/[\r\n]/);
  eachCsvRow(eol < 0 ? text : text.slice(0, eol), (r) => (head = r.map(plainText)));
  return head;
}
