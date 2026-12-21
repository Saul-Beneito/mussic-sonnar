// Tipos de las respuestas del backend.

// Foto de perfil: la de un artista o la portada de un álbum
export type Avatar = { kind: "ARTIST"; name: string } | { kind: "ALBUM"; name: string; artist: string; image: string };

export interface User {
  id: string;
  email: string | null;
  name: string | null;
  // Nombre público para los amigos (null hasta que lo elige)
  username: string | null;
  isGuest: boolean;
  avatar?: Avatar | null;
  createdAt: string;
}

export type Mode = "parecidos" | "descubrimiento" | "fuera";

export interface Recommendation {
  name: string;
  listeners: number;
  tags: string[];
  score: number;
  reason: string;
  emerging: boolean;
}

export interface RecommendationsResult {
  empty: boolean;
  profile: { artists: number; tracks: number; genres: number; likes: number };
  defaultMode: Mode;
  modes: Record<Mode, Recommendation[]>;
  tracks: { name: string; artist: string; score: number; reason: string; playable?: boolean }[];
  albums: { name: string; artist: string; image: string | null; reason: string }[];
  // Géneros cercanos a tus gustos que aún no están en tu perfil
  newGenres: { tag: string; reason: string }[];
  // Cuánto sabe la web de ti
  level: Level;
  // Idiomas elegidos (vacío = todos) y artistas cuyo idioma aún se está averiguando
  languages: string[];
  languagesPending: number;
}

// Recomendaciones a medio calcular: se van enseñando
export interface Progress {
  job: string;
  version: number;
  done: boolean;
  stage: "artistas" | "canciones" | "listo";
  result: RecommendationsResult;
}

export const MODES: Mode[] = ["parecidos", "descubrimiento", "fuera"];

export interface Level {
  level: number;
  points: number;
  missing: number | null;
  next: number | null;
  from: number;
}

// Secciones extra de Descubrir
export type MoreSection = { id: string; title: string; subtitle: string } & (
  | { kind: "ARTIST"; items: { name: string; reason: string }[] }
  | { kind: "TRACK"; items: { name: string; artist: string; reason: string }[] }
  | { kind: "ALBUM"; items: { name: string; artist: string; image: string | null; reason: string }[] }
);
// Las secciones extra llegan por partes: cada respuesta trae las que ya están
export interface MoreProgress {
  job: string;
  version: number;
  done: boolean;
  sections: MoreSection[];
  level: Level;
}

// Perfil de sonido (de 0 a 1, salvo el tempo en BPM)
export interface SoundProfile {
  energy: number;
  valence: number;
  danceability: number;
  acousticness: number;
  instrumentalness: number;
  tempo: number;
  tracks: number;
}

export interface UserSound {
  profile: SoundProfile | null;
  description: string | null;
  artists: number;
  total: number;
  pending: number;
  extremes: { calm: string; intense: string } | null;
}

export interface GenrePage {
  tag: string;
  description: string | null;
  artists: { name: string; listeners: number }[];
  emerging: { name: string; listeners: number }[];
  tracks: { name: string; artist: string }[];
  albums: AlbumResult[];
}

export type TasteKind = "ARTIST" | "TRACK" | "GENRE";
export type FavoriteKind = "ARTIST" | "TRACK" | "ALBUM";

export interface SavedItem<K extends string = string> {
  id: string;
  kind: K;
  name: string;
  artistName: string | null;
  createdAt: string;
}
// Elegido a mano o importado
export type TasteSource = "MANUAL" | "LASTFM" | "SPOTIFY" | "APPLE" | "YOUTUBE" | "LIST";
export type ImportSource = Exclude<TasteSource, "MANUAL">;
export const SOURCE_LABEL: Record<ImportSource, string> = { SPOTIFY: "Spotify", APPLE: "Apple Music", YOUTUBE: "YouTube Music", LASTFM: "Last.fm", LIST: "Lista" };
export type Taste = SavedItem<TasteKind> & { source: TasteSource };
export type Favorite = SavedItem<FavoriteKind>;

export interface AlbumResult {
  name: string;
  artist: string;
  image: string | null;
}

export interface SearchResults {
  artists: { name: string; listeners: number }[];
  tracks: { name: string; artist: string; listeners: number }[];
  albums: AlbumResult[];
  genres: string[];
}

export interface ArtistInfo {
  name: string;
  listeners: number;
  playcount: number;
  url: string;
  bio: string | null;
  tags: string[];
  topTracks: { name: string; listeners: number }[];
  topAlbums: AlbumResult[];
  similar: { name: string; match: number }[];
}

export interface PlaylistSummary {
  id: string;
  name: string;
  count: number;
  artists: string[];
}
export interface PlaylistItem {
  id: string;
  name: string;
  artistName: string;
}
export interface PlaylistFull {
  id: string;
  name: string;
  items: PlaylistItem[];
}

// Escuchas que el usuario quiso guardar al importar
export interface ListenSummary {
  plays: number;
  songs: number;
  sources: { source: ImportSource; songs: number; plays: number; updatedAt: string }[];
  tracks: { name: string; artistName: string; plays: number }[];
  artists: { name: string; plays: number }[];
}

export type Criterion = "genero" | "musical" | "relacionados" | "descubrimiento";

// Estadísticas de Mi Música
export interface Stats {
  recommended: number;
  discovered: { name: string; emerging: boolean | null }[];
  discoveredTotal: number;
  emergingShare: number | null;
  likes: number;
  dislikes: number;
  modes: { mode: Mode; likes: number; dislikes: number }[];
  genres: { tag: string; share: number }[];
  evolution: {
    unit: "week" | "month";
    series: string[];
    periods: { start: string; shares: Record<string, number>; items: number; energy: number | null; valence: number | null }[];
  };
  learning: { enabled: boolean; active: boolean; likes: number; dislikes: number; missing: number; best: Criterion | null; worst: Criterion | null };
}

// Enlace a la página de un artista
export function artistHref(name: string) {
  return `/artista/${encodeURIComponent(name)}`;
}

// Enlace a la ficha de un álbum
export function albumHref(artist: string, name: string) {
  return `/album/${encodeURIComponent(artist)}/${encodeURIComponent(name)}`;
}

export interface AlbumPage {
  name: string;
  artist: string;
  image: string | null;
  description: string | null;
  releaseDate: string | null;
  label: string | null;
  tags: string[];
  tracks: { name: string; duration: number; popular: boolean }[];
  facts: string[];
}

// Misma normalización que el backend, para saber si algo ya está guardado
export function itemKey(name: string, artistName?: string | null) {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return artistName ? `${norm(artistName)}::${norm(name)}` : norm(name);
}

export function formatCount(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)} mil`;
  return String(n);
}

// ---- Amigos ----
// Relación con otra persona, vista desde quien pregunta
export type Relation = "amigos" | "enviada" | "recibida" | "ninguna";

export interface FriendCard {
  username: string;
  name: string | null;
  avatar?: Avatar | null;
  since: string;
}

export interface FriendsList {
  username: string | null;
  friends: FriendCard[];
  incoming: FriendCard[];
  outgoing: FriendCard[];
}

export interface FriendItem {
  kind: string;
  name: string;
  artistName: string | null;
  // También está en mis gustos o favoritos
  common: boolean;
  // Mi favorito con lo mismo, para que el corazón salga lleno
  favoriteId: string | null;
}

export interface FriendProfile {
  user: FriendCard;
  tastes: FriendItem[];
  favorites: FriendItem[];
  commonArtists: string[];
}
