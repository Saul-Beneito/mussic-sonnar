import { normalizeName } from '../images/artist-images.service.js';
import type { LastfmService } from '../lastfm/lastfm.service.js';
import { trackKey } from './scoring.js';

// "Más como esto": 3 cosas del mismo tipo para enseñar justo debajo de algo que te ha gustado.
//   canción → 3 canciones parecidas · artista → 3 artistas similares · álbum → 3 álbumes parecidos
// Siempre de artistas distintos entre sí y distintos del que te ha gustado, para que sean descubrimientos.

export type MoreLikeKind = 'TRACK' | 'ARTIST' | 'ALBUM';

export interface MoreLikeResult {
  tracks?: { name: string; artist: string }[];
  artists?: { name: string; match: number }[];
  albums?: { name: string; artist: string; image: string | null }[];
}

// De una lista de canciones parecidas, las mejores de artistas distintos (y que no sean del artista original)
export function pickDistinct(
  artist: string,
  similar: { name: string; artist: string; match: number }[],
  exclude: Set<string> = new Set(),
  count = 3,
): { name: string; artist: string }[] {
  const seen = new Set([normalizeName(artist)]);
  const out: { name: string; artist: string }[] = [];
  for (const t of [...similar].sort((a, b) => b.match - a.match)) {
    const a = normalizeName(t.artist);
    if (seen.has(a) || exclude.has(trackKey(t.artist, t.name))) continue;
    seen.add(a);
    out.push({ name: t.name, artist: t.artist });
    if (out.length === count) break;
  }
  return out;
}

// `known`: artistas que la persona ya tiene en sus gustos o favoritos (no se le sugieren)
export async function moreLike(
  lastfm: LastfmService,
  kind: MoreLikeKind,
  artist: string,
  name?: string,
  known: string[] = [],
  count = 3,
): Promise<MoreLikeResult> {
  const knownSet = new Set(known.map(normalizeName));
  const similarArtists = async (exclude: string[]) => {
    const used = new Set([normalizeName(artist), ...knownSet, ...exclude.map(normalizeName)]);
    return (await lastfm.similarArtists(artist, Math.max(12, count * 3)).catch(() => [])).filter((a) => !used.has(normalizeName(a.name)));
  };

  if (kind === 'ARTIST') {
    return { artists: (await similarArtists([])).slice(0, count) };
  }

  if (kind === 'ALBUM') {
    // Last.fm no compara discos entre sí: el disco más escuchado de los artistas más parecidos
    const artists = (await similarArtists([])).slice(0, count + 2);
    const tops = await Promise.all(artists.map((a) => lastfm.topAlbums(a.name, 2).catch(() => [])));
    const albums = artists.flatMap((a, i) => {
      const al = tops[i].find((x) => x.image) ?? tops[i][0];
      return al ? [{ name: al.name, artist: a.name, image: al.image }] : [];
    });
    return { albums: albums.slice(0, count) };
  }

  // Canción: canciones parecidas; si no hay bastantes, la más escuchada de los artistas parecidos
  let tracks: { name: string; artist: string }[] = [];
  if (name) {
    const similar = (await lastfm.similarTracks(artist, name, 50).catch(() => [])).filter((t) => !knownSet.has(normalizeName(t.artist)));
    tracks = pickDistinct(artist, similar, new Set(), count);
  }
  if (tracks.length < count) {
    const missing = count - tracks.length;
    const artists = (await similarArtists(tracks.map((t) => t.artist))).slice(0, missing + 2);
    const tops = await Promise.all(artists.map((a) => lastfm.topTrack(a.name).catch(() => null)));
    artists.forEach((a, i) => {
      const top = tops[i];
      if (top && tracks.length < count) tracks.push({ name: top, artist: a.name });
    });
  }
  return { tracks: tracks.slice(0, count) };
}
