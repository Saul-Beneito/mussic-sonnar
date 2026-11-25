// Clave para no guardar dos veces lo mismo (sin distinguir mayúsculas ni espacios)
export function itemKey(name: string, artistName?: string | null): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return artistName ? `${norm(artistName)}::${norm(name)}` : norm(name);
}
