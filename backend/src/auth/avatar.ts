// Foto de perfil: la foto de un artista o la portada de un álbum. Solo se guarda qué se eligió (y, del
// álbum, la dirección de su portada en Deezer, que el servidor comprueba al guardarlo).

export type Avatar = { kind: 'ARTIST'; name: string } | { kind: 'ALBUM'; name: string; artist: string; image: string };

// Portadas de Deezer: solo se aceptan imágenes de su CDN
export const isDeezerImage = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'dzcdn.net' || u.hostname.endsWith('.dzcdn.net'));
  } catch {
    return false;
  }
};

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

// Lo guardado en la base de datos, comprobado (si no tiene la forma esperada, como si no hubiera foto)
export function readAvatar(value: unknown): Avatar | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const name = str(v.name);
  if (!name) return null;
  if (v.kind === 'ARTIST') return { kind: 'ARTIST', name };
  const artist = str(v.artist);
  const image = str(v.image);
  if (v.kind === 'ALBUM' && artist && image && isDeezerImage(image)) return { kind: 'ALBUM', name, artist, image };
  return null;
}
