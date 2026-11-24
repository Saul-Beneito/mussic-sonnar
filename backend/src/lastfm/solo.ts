import { normalizeName } from '../images/artist-images.service.js';

// Colaboraciones que Last.fm lista como si fueran un artista ("Carolina Durante, Barry B").
// Se distinguen de los grupos que llevan coma o "&" en el nombre por los oyentes: una colaboración tiene
// muchísimos menos que sus miembros (2 frente a 70.767 y 38.390), y un grupo de verdad, no
// ("Earth, Wind & Fire" tiene 3 millones; "Earth", 337 mil).

// El "+" no cuenta: Last.fm lo convierte en espacio y confunde "Dan + Shay" o "Florence + the Machine"
const SEPARATOR = /\s*[,;]\s*|\s*\/\s*|\s+(?:feat\.?|ft\.?|featuring|with|con|&|y|e|x|and|vs\.?)\s+/gi;
const STRONG = /^\s*[,;]\s*$|feat|ft|with|con/i; // coma o "feat.": casi siempre son varios artistas
const ALWAYS = /feat|ft\b|ft\./i;
const MAX_PARTS = 5;

export interface Listeners {
  name: string; // nombre corregido por Last.fm
  listeners: number;
}

export interface Cut {
  // "Tyler, The Creator" de "Tyler, The Creator, Kali Uchis"
  head: string;
  // Lo primero que va detrás: "Kali Uchis"
  tail: string;
  separator: string;
}

// Todas las formas de cortar el nombre en "artista principal" + "resto"
export function cuts(name: string): Cut[] {
  const marks = [...name.matchAll(SEPARATOR)].slice(0, MAX_PARTS - 1);
  return marks
    .map((m, i): Cut => {
      const from = m.index + m[0].length;
      return { head: name.slice(0, m.index).trim(), tail: name.slice(from, marks[i + 1]?.index ?? name.length).trim(), separator: m[0] };
    })
    .filter((c) => c.head && c.tail);
}

// `listeners` devuelve los oyentes de un nombre (null = no existe). Devuelve el artista principal, o null si
// el nombre es de un solo artista o grupo.
export async function mainArtist(name: string, listeners: (n: string) => Promise<Listeners | null>): Promise<string | null> {
  const options = cuts(name);
  if (options.length === 0) return null;
  const whole = await listeners(name);
  const heads = await Promise.all(options.map((c) => listeners(c.head)));
  // "Fito & Fitipaldis": Last.fm corrige "Fito" al propio grupo, así que no es otro artista
  const valid = options.flatMap((cut, i) => {
    const h = heads[i];
    return h && normalizeName(h.name) === normalizeName(cut.head) ? [{ cut, name: h.name, listeners: h.listeners }] : [];
  });
  if (valid.length === 0) return null;
  const best = valid.sort((a, b) => b.listeners - a.listeners)[0];

  // Last.fm ya lo corrige a uno solo ("Disclosure, London Grammar" → Disclosure)
  if (whole && normalizeName(whole.name) === normalizeName(best.name)) return best.name;
  if (ALWAYS.test(best.cut.separator)) return best.name;

  const own = whole && normalizeName(whole.name) === normalizeName(name) ? whole.listeners : 0;
  const tail = (await listeners(best.cut.tail))?.listeners ?? 0;
  if (STRONG.test(best.cut.separator)) return own < best.listeners * 0.2 && tail >= 20 ? best.name : null;
  // Con "&", "y", "x"... hay muchos dúos: hace falta que los dos sean mucho más conocidos por separado
  return own < Math.min(best.listeners, tail) * 0.1 ? best.name : null;
}
