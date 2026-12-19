// Llevar una playlist a otro servicio: enlaces a su buscador, texto y CSV (para TuneMyMusic, Soundiiz...).

export interface ExportSong {
  name: string;
  artistName: string;
}

export type Target = "spotify" | "apple" | "youtube";

export const TARGETS: { id: Target; label: string }[] = [
  { id: "spotify", label: "Spotify" },
  { id: "apple", label: "Apple Music" },
  { id: "youtube", label: "YouTube Music" },
];

// Sin "(Remastered)" ni similares, que estropean la búsqueda; "(feat. X)" sí ayuda
const query = (s: ExportSong) => `${s.artistName} ${s.name.replace(/\s*[([][^)\]]*(remaster|version|versión|edit|mono|stereo|live|en directo)[^)\]]*[)\]]/gi, "").replace(/\s+-\s+(remaster|live|edit|mono|stereo).*$/i, "")}`.trim();

export function searchLink(target: Target, song: ExportSong): string {
  const q = encodeURIComponent(query(song));
  if (target === "spotify") return `https://open.spotify.com/search/${q}/tracks`;
  if (target === "apple") return `https://music.apple.com/es/search?term=${q}`;
  return `https://music.youtube.com/search?q=${q}`;
}

export const toText = (songs: ExportSong[]) => songs.map((s) => `${s.artistName} - ${s.name}`).join("\n");

export function toCsv(playlist: string, songs: ExportSong[]): string {
  const cell = (s: string) => {
    // Un valor que empieza por = + - @ se ejecutaría como fórmula al abrirlo en Excel
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = songs.map((s) => [s.name, s.artistName, playlist].map(cell).join(","));
  return `﻿${["Track name,Artist name,Playlist name", ...rows].join("\r\n")}\r\n`;
}

// Nombre de archivo válido en cualquier sistema
export const fileName = (playlist: string, ext: "csv" | "txt" = "csv") => `${playlist.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "playlist"}.${ext}`;

// El servicio que usa cada persona, solo para enseñarle ese primero
const KEY = "mussic-servicio";
export function savedTarget(): Target | null {
  try {
    const v = localStorage.getItem(KEY);
    return TARGETS.some((t) => t.id === v) ? (v as Target) : null;
  } catch {
    return null;
  }
}
export function saveTarget(t: Target) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    // almacenamiento bloqueado: no se recuerda
  }
}
