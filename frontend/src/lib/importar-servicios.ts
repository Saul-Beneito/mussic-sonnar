// Archivos de música de Spotify, Apple Music y YouTube Music. Se reconocen por su contenido (cabeceras y
// campos) porque los nombres cambian con el idioma y con los años. De una copia de datos solo se abren los
// archivos de música: ni búsquedas, ni pagos, ni direcciones, ni comentarios.

import { IN_LIBRARY, MIN_PLAY_MS, SAVED_ARTIST, SAVED_TRACK, Tally, arr, csvHeader, eachCsvRow, plainText, splitArtistTrack, str, type Json } from "./importar-comun";

export type Service = "SPOTIFY" | "APPLE" | "YOUTUBE" | "LIST";

// ---- Qué archivos de una copia de datos se abren ----

export type FileKind =
  | "spotify-extended"
  | "spotify-history"
  | "spotify-library"
  | "spotify-playlist"
  | "apple-daily"
  | "apple-activity"
  | "apple-plays"
  | "apple-library"
  | "apple-likes"
  | "youtube-history"
  | "youtube-library"
  | "zip";

export function fileKind(path: string): FileKind | null {
  const parts = path.split(/[\\/]/);
  const name = plainText(parts.pop() ?? "");
  const folder = plainText(parts.pop() ?? "");
  if (name.startsWith("._")) return null;

  if (/^(streaming_history_audio|endsong)_?.*\.json$/.test(name)) return "spotify-extended";
  if (/^streaminghistory(_music)?_?\d*\.json$/.test(name)) return "spotify-history";
  if (/^yourlibrary\d*\.json$/.test(name)) return "spotify-library";
  if (/^playlist\d*\.json$/.test(name)) return "spotify-playlist";

  if (/^apple music.*play history daily tracks.*\.csv$/.test(name)) return "apple-daily";
  if (/^apple music play activity.*\.csv$/.test(name)) return "apple-activity";
  if (/^apple music.*track play history.*\.csv$/.test(name)) return "apple-plays";
  if (/^apple music library tracks.*\.json$/.test(name)) return "apple-library";
  if (/^apple music.*(favorites|favourites|likes and dislikes).*\.csv$/.test(name)) return "apple-likes";
  // Dentro de la copia de Apple hay otros .zip
  if (/^(apple_media_services|apple media services.*|apple music library tracks.*|apple music activity.*)\.zip$/.test(name)) return "zip";

  // YouTube: la carpeta del historial, menos las búsquedas; y la de música, menos lo que no sean canciones
  if (/\.(json|html)$/.test(name) && /^(history|historial|historique|verlauf|historico|cronologia)$/.test(folder) && !/search|busqueda|recherche|such|cerca|pesquisa/.test(name)) return "youtube-history";
  if (/^watch-history\.(json|html)$/.test(name) || /^historial de (reproducciones|visualizaciones)\.(json|html)$/.test(name)) return "youtube-history";
  if (/\.csv$/.test(name) && (/^(music|musica|musique|musik)\b/.test(folder) || /(library|biblioteca).*(song|cancion)|(song|cancion).*(library|biblioteca)/.test(name))) return "youtube-library";
  return null;
}

// ---- Spotify ----

const isSpotify = (k: FileKind) => k.startsWith("spotify");

function addSpotify(t: Tally, kind: FileKind, json: unknown) {
  if (kind === "spotify-extended") {
    for (const p of arr(json)) {
      if (Number(p.ms_played) >= MIN_PLAY_MS) t.add(str(p.master_metadata_album_artist_name), str(p.master_metadata_track_name) || null, 1, 1);
    }
  } else if (kind === "spotify-history") {
    for (const p of arr(json)) if (Number(p.msPlayed) >= MIN_PLAY_MS) t.add(str(p.artistName), str(p.trackName) || null, 1, 1);
  } else if (kind === "spotify-library") {
    const lib = (json ?? {}) as Json;
    for (const s of arr(lib.tracks)) t.add(str(s.artist), str(s.track) || null, SAVED_TRACK);
    for (const a of arr(lib.artists)) t.add(str(a.name), null, SAVED_ARTIST);
  } else if (kind === "spotify-playlist") {
    for (const pl of arr((json as Json)?.playlists)) {
      for (const item of arr(pl.items)) {
        const tr = (item.track ?? null) as Json | null;
        if (tr) t.add(str(tr.artistName), str(tr.trackName) || null, IN_LIBRARY);
      }
    }
  }
}

// ---- Apple Music: copia de datos ----

// "Artista - Canción", con la columna del artista aparte si existe
function addDescribed(t: Tally, text: string, weight: number, plays = 0) {
  const parts = splitArtistTrack(text);
  if (parts) t.add(parts[0], parts[1], weight, plays);
}

function addAppleCsv(t: Tally, text: string): boolean {
  const head = csvHeader(text);
  const col = (...names: string[]) => names.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
  const description = col("track description", "track name", "item description");
  const song = col("song name");
  const artist = col("artist name", "container artist name");
  const ms = col("play duration milliseconds");
  const count = col("play count");
  const preference = col("preference");
  // Si el artista va en su propia columna y no hay duración, es una playlist cualquiera, no un archivo de Apple
  if (description >= 0 ? head.some((h) => /^artist/.test(h)) : !(song >= 0 && artist >= 0 && ms >= 0)) return false;
  let first = true;
  eachCsvRow(text, (r) => {
    if (first) {
      first = false;
      return;
    }
    if (preference >= 0) {
      // Solo los "me gusta": un "no me gusta" no suma
      if (/^(like|love|favou?rite)/i.test((r[preference] ?? "").trim())) addDescribed(t, r[description] ?? "", SAVED_TRACK);
      return;
    }
    if (ms >= 0 && Number(r[ms]) < MIN_PLAY_MS) return;
    const n = count >= 0 ? Math.max(1, Number(r[count]) || 1) : 1;
    if (description >= 0) addDescribed(t, r[description] ?? "", n, n);
    else t.add((r[artist] ?? "").trim(), (r[song] ?? "").trim() || null, n, n);
  });
  return true;
}

// Si hay historial, la biblioteca solo suma un poco (las escuchas ya están contadas)
function addAppleLibrary(t: Tally, json: unknown, hasHistory: boolean) {
  for (const s of arr(json)) {
    const plays = Number(s["Track Play Count"] ?? s["Play Count"]) || 0;
    const loved = /love|like|favou?rite/i.test(str(s["Track Like Rating"])) && !/dislike/i.test(str(s["Track Like Rating"]));
    t.add(str(s["Artist"]) || str(s["Album Artist"]), str(s["Title"]) || str(s["Name"]) || null, IN_LIBRARY + (hasHistory ? 0 : plays) + (loved ? SAVED_TRACK : 0), hasHistory ? 0 : plays);
  }
}

// ---- Apple Music: biblioteca exportada (.xml) y playlist exportada (.txt) ----

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

export const isAppleXml = (text: string) => text.slice(0, 5000).includes("<plist") && text.includes("<key>Track ID</key>");

function addAppleXml(t: Tally, text: string, hasHistory: boolean) {
  // Cada canción es un <dict> que empieza por su Track ID y, dentro de las playlists, solo lleva eso
  for (const block of text.split("<dict>")) {
    if (!block.trimStart().startsWith("<key>Track ID</key>")) continue;
    const value = (key: string) => {
      const i = block.indexOf(`<key>${key}</key><`);
      if (i < 0) return "";
      const start = block.indexOf(">", i + key.length + 11) + 1;
      return decodeEntities(block.slice(start, block.indexOf("<", start))).trim();
    };
    const has = (key: string) => block.includes(`<key>${key}</key><true/>`);
    if (["Podcast", "Movie", "TV Show", "Has Video", "Audiobook"].some(has) && !has("Music Video")) continue;
    if (/stream|podcast|audiobook/i.test(value("Kind") + value("Genre"))) continue;
    const plays = Number(value("Play Count")) || 0;
    const weight = IN_LIBRARY + plays + (has("Loved") || has("Favorited") ? SAVED_TRACK : 0);
    t.add(value("Artist") || value("Album Artist"), value("Name") || null, weight, hasHistory ? 0 : plays);
  }
}

// ---- YouTube Music (Google Takeout) ----

const WATCHED = /^(watched|has visto|viste|se ha visto|se vio|has escuchado|listened to|has mirat|vous avez regardé|a regardé|assistiu a|você assistiu a|hai guardato)\s+/i;
const TOPIC = /\s+-\s+(topic|tema|thema|thème|tópico|argomento)$/i;

// Quita "(Official Video)", "[Lyric Video]", "(Audio)"...
export const cleanVideoTitle = (s: string) =>
  s.replace(/\s*[([][^)\]]*(official|oficial|video|v[ií]deo|lyrics?|letra|audio|visuali[sz]er|remaster(ed)?|hd|4k)[^)\]]*[)\]]/gi, "").trim();

// Una reproducción: `header` es el producto, `channel` el canal. Solo música: lo de YouTube Music y los
// canales automáticos de artista ("Nirvana - Topic").
export function addYoutubePlay(t: Tally, header: string, rawTitle: string, channel: string) {
  if (!channel || /^https?:/.test(rawTitle)) return;
  const topic = TOPIC.test(channel);
  if (!topic && plainText(header) !== "youtube music") return;
  const artist = channel.replace(TOPIC, "").replace(/\s*vevo$/i, "").trim();
  const title = cleanVideoTitle(rawTitle.replace(WATCHED, "")) || rawTitle;
  if (topic) return t.add(artist, title, 1, 1);
  // Un videoclip: "Nirvana - Lithium (Official Video)" en el canal de Nirvana o de su discográfica
  const parts = splitArtistTrack(title);
  if (parts) t.add(parts[0], parts[1], 1, 1);
  else t.add(artist, title, 1, 1);
}

const isYoutubeActivity = (json: unknown) => arr(json).slice(0, 50).some((x) => "header" in x && "title" in x && ("titleUrl" in x || "products" in x));

function addYoutubeJson(t: Tally, json: unknown) {
  for (const e of arr(json)) addYoutubePlay(t, str(e.header), str(e.title), str(arr(e.subtitles)[0]?.name));
}

export const isYoutubeHtml = (text: string) => text.includes("outer-cell") && text.includes("mdl-typography--title");

function addYoutubeHtml(t: Tally, text: string) {
  const CELL = /mdl-typography--title">([^<]*)<[\s\S]*?content-cell[^>]*>([^<]*)<a [^>]*>([^<]*)<\/a>\s*<br\s*\/?>\s*<a [^>]*>([^<]*)<\/a>/;
  for (const cell of text.split("outer-cell")) {
    const m = CELL.exec(cell);
    if (m) addYoutubePlay(t, decodeEntities(m[1]).trim(), decodeEntities(m[3]).trim(), decodeEntities(m[4]).trim());
  }
}

const SONG_COL = /^(song title|track title|titulo de (la )?cancion|nombre de (la )?cancion|titre (de la )?chanson|titre du morceau|songtitel)$/;
const SONG_ARTIST_COL = /^(artist names?( ?1)?|nombre del? artista( ?1)?|artista( ?1)?|nom de l'artiste( ?1)?|name des kunstlers( ?1)?)$/;

function addYoutubeLibrary(t: Tally, text: string): boolean {
  const head = csvHeader(text);
  const song = head.findIndex((h) => SONG_COL.test(h));
  const artist = head.findIndex((h) => SONG_ARTIST_COL.test(h));
  if (song < 0 || artist < 0) return false;
  let first = true;
  eachCsvRow(text, (r) => {
    if (!first) t.add((r[artist] ?? "").trim(), (r[song] ?? "").trim() || null, SAVED_TRACK);
    first = false;
  });
  return true;
}

// ---- CSV o .txt de playlists (Exportify, TuneMyMusic, Soundiiz, app Música...) ----

function addPlaylist(t: Tally, text: string): boolean {
  const head = csvHeader(text);
  const artist = head.findIndex((h) => /^(artist|artista|interprete|creator|autor)(s|\(s\))?( name(\(s\)|s)?)?$/.test(h));
  const track = head.findIndex((h) => /^(track|song|title|name|cancion|titulo|nombre)( name| title)?$/.test(h));
  const plays = head.findIndex((h) => /^(plays|play count|reproducciones)$/.test(h));
  if (artist < 0) return false;
  let first = true;
  eachCsvRow(text, (r) => {
    if (first) {
      first = false;
      return;
    }
    // "Artista A, Artista B" o "Artista A;Artista B": cuenta el principal ("Tyler, The Creator" es uno solo)
    const name = (r[artist] ?? "").split(/;|,(?!\s*the\b)/i)[0].trim();
    const n = plays >= 0 ? Math.max(0, Math.floor(Number(r[plays]) || 0)) : 0;
    t.add(name, track >= 0 ? (r[track] ?? "").trim() || null : null, 1 + n, n);
  });
  return true;
}

// ---- .txt con una canción por línea: "Artista - Canción" (TuneMyMusic, el botón Exportar de Mussic Sonnar) ----

function addDashLines(t: Tally, text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\uFEFF/, "").replace(/^\s*(?:\d{1,4}[.)]\s+|[-*•]\s+)/, "").trim())
    .filter(Boolean);
  const songs = lines.map((l) => splitArtistTrack(l.replace(/\s[–—]\s/, " - ")));
  // Solo si casi todo el archivo tiene esa forma: si no, no es una lista de canciones
  if (lines.length === 0 || songs.filter(Boolean).length < lines.length * 0.6) return false;
  for (const s of songs) if (s) t.add(s[0], s[1] || null, 1);
  return true;
}

// ---- Todo junto ----

export interface MusicFile {
  path: string;
  text: string;
}

export class UnreadableFile extends Error {}

export function readMusicFiles(files: MusicFile[]): { tally: Tally; service: Service } {
  const t = new Tally();
  const services = new Map<Service, number>();
  const note = (s: Service) => services.set(s, (services.get(s) ?? 0) + 1);
  const kinds = files.map((f) => fileKind(f.path));
  const skip = new Set<FileKind>();
  // El mismo historial puede venir en varios archivos: se usa solo el más completo
  if (kinds.includes("spotify-extended")) skip.add("spotify-history");
  if (kinds.includes("apple-daily")) skip.add("apple-activity").add("apple-plays");
  else if (kinds.includes("apple-activity")) skip.add("apple-plays");
  const appleHistory = kinds.some((k) => k === "apple-daily" || k === "apple-activity" || k === "apple-plays");

  files.forEach((f, i) => {
    const kind = kinds[i];
    if (kind && skip.has(kind)) return;
    if (/\.json$/i.test(f.path)) {
      let json: unknown;
      try {
        json = JSON.parse(f.text);
      } catch {
        throw new UnreadableFile(`No se puede leer ${f.path.split(/[\\/]/).pop()}: está incompleto o no es un archivo de música.`);
      }
      const sample = arr(json)[0] ?? {};
      if (kind && isSpotify(kind)) {
        addSpotify(t, kind, json);
        note("SPOTIFY");
      } else if (isYoutubeActivity(json)) {
        addYoutubeJson(t, json);
        note("YOUTUBE");
      } else if (kind === "apple-library" || "Track Play Count" in sample || ("Track Identifier" in sample && "Title" in sample)) {
        addAppleLibrary(t, json, appleHistory);
        note("APPLE");
      } else if ("master_metadata_track_name" in sample || ("artistName" in sample && "msPlayed" in sample)) {
        addSpotify(t, "master_metadata_track_name" in sample ? "spotify-extended" : "spotify-history", json);
        note("SPOTIFY");
      }
    } else if (isYoutubeHtml(f.text)) {
      addYoutubeHtml(t, f.text);
      note("YOUTUBE");
    } else if (isAppleXml(f.text)) {
      addAppleXml(t, f.text, appleHistory);
      note("APPLE");
    } else if (/\.(csv|txt|tsv)$/i.test(f.path)) {
      if (kind !== "youtube-library" && addAppleCsv(t, f.text)) note("APPLE");
      else if (addYoutubeLibrary(t, f.text)) note("YOUTUBE");
      else if (!kind && addPlaylist(t, f.text)) note("LIST");
      else if (!kind && addDashLines(t, f.text)) note("LIST");
    }
  });
  const service = [...services.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "LIST";
  return { tally: t, service };
}
