// Géneros del test de gustos y de Explorar, de más a menos popular: ordenados por el número de personas
// que usan cada etiqueta en Last.fm (dato "reach", consultado el 22/11/2026). `tag` es la etiqueta que se guarda.

export type Family = "rock" | "metal" | "pop" | "electronica" | "urbana" | "latina" | "jazz" | "folk" | "clasica";

export const FAMILIES: { id: Family; label: string; hue: number }[] = [
  { id: "rock", label: "Rock", hue: 265 },
  { id: "metal", label: "Metal y punk", hue: 330 },
  { id: "pop", label: "Pop", hue: 300 },
  { id: "electronica", label: "Electrónica", hue: 225 },
  { id: "urbana", label: "Urbana", hue: 280 },
  { id: "latina", label: "Latina", hue: 345 },
  { id: "jazz", label: "Jazz, soul y blues", hue: 245 },
  { id: "folk", label: "Folk y cantautores", hue: 255 },
  { id: "clasica", label: "Clásica y bandas sonoras", hue: 210 },
];

export const GENRES: { tag: string; label: string; family: Family }[] = [
  { tag: "rock", label: "Rock", family: "rock" },
  { tag: "alternative", label: "Alternativo", family: "rock" },
  { tag: "electronic", label: "Electrónica", family: "electronica" },
  { tag: "indie", label: "Indie", family: "pop" },
  { tag: "pop", label: "Pop", family: "pop" },
  { tag: "metal", label: "Metal", family: "metal" },
  { tag: "folk", label: "Folk", family: "folk" },
  { tag: "ambient", label: "Ambient", family: "electronica" },
  { tag: "jazz", label: "Jazz", family: "jazz" },
  { tag: "experimental", label: "Experimental", family: "electronica" },
  { tag: "punk", label: "Punk", family: "metal" },
  { tag: "classic rock", label: "Rock clásico", family: "rock" },
  { tag: "dance", label: "Dance", family: "pop" },
  { tag: "hip-hop", label: "Hip hop", family: "urbana" },
  { tag: "hard rock", label: "Hard rock", family: "rock" },
  { tag: "rap", label: "Rap", family: "urbana" },
  { tag: "singer-songwriter", label: "Cantautor", family: "folk" },
  { tag: "chillout", label: "Chill out", family: "electronica" },
  { tag: "soul", label: "Soul", family: "jazz" },
  { tag: "progressive rock", label: "Rock progresivo", family: "rock" },
  { tag: "blues", label: "Blues", family: "jazz" },
  { tag: "heavy metal", label: "Heavy metal", family: "metal" },
  { tag: "soundtrack", label: "Bandas sonoras", family: "clasica" },
  { tag: "industrial", label: "Industrial", family: "metal" },
  { tag: "funk", label: "Funk", family: "jazz" },
  { tag: "reggae", label: "Reggae", family: "urbana" },
  { tag: "psychedelic", label: "Psicodelia", family: "rock" },
  { tag: "house", label: "House", family: "electronica" },
  { tag: "classical", label: "Música clásica", family: "clasica" },
  { tag: "death metal", label: "Death metal", family: "metal" },
  { tag: "techno", label: "Techno", family: "electronica" },
  { tag: "trip-hop", label: "Trip-hop", family: "electronica" },
  { tag: "grunge", label: "Grunge", family: "rock" },
  { tag: "metalcore", label: "Metalcore", family: "metal" },
  { tag: "emo", label: "Emo", family: "metal" },
  { tag: "post-rock", label: "Post-rock", family: "rock" },
  { tag: "trance", label: "Trance", family: "electronica" },
  { tag: "new wave", label: "New wave", family: "rock" },
  { tag: "black metal", label: "Black metal", family: "metal" },
  { tag: "thrash metal", label: "Thrash metal", family: "metal" },
  { tag: "progressive metal", label: "Metal progresivo", family: "metal" },
  { tag: "britpop", label: "Britpop", family: "rock" },
  { tag: "post-punk", label: "Post-punk", family: "rock" },
  { tag: "country", label: "Country", family: "folk" },
  { tag: "rnb", label: "R&B", family: "urbana" },
  { tag: "ska", label: "Ska", family: "metal" },
  { tag: "nu metal", label: "Nu metal", family: "metal" },
  { tag: "power metal", label: "Power metal", family: "metal" },
  { tag: "synthpop", label: "Synthpop", family: "pop" },
  { tag: "pop punk", label: "Pop punk", family: "metal" },
  { tag: "symphonic metal", label: "Metal sinfónico", family: "metal" },
  { tag: "shoegaze", label: "Shoegaze", family: "rock" },
  { tag: "doom metal", label: "Doom metal", family: "metal" },
  { tag: "latin", label: "Latina", family: "latina" },
  { tag: "dubstep", label: "Dubstep", family: "electronica" },
  { tag: "drum and bass", label: "Drum and bass", family: "electronica" },
  { tag: "disco", label: "Disco", family: "pop" },
  { tag: "new age", label: "New age", family: "clasica" },
  { tag: "lo-fi", label: "Lo-fi", family: "rock" },
  { tag: "folk metal", label: "Folk metal", family: "metal" },
  { tag: "dream pop", label: "Dream pop", family: "pop" },
  { tag: "hardcore punk", label: "Hardcore", family: "metal" },
  { tag: "opera", label: "Ópera", family: "clasica" },
  { tag: "gospel", label: "Gospel", family: "jazz" },
  { tag: "k-pop", label: "K-pop", family: "pop" },
  { tag: "trap", label: "Trap", family: "urbana" },
  { tag: "flamenco", label: "Flamenco", family: "latina" },
  { tag: "tango", label: "Tango", family: "latina" },
  { tag: "video game music", label: "Música de videojuegos", family: "clasica" },
  { tag: "salsa", label: "Salsa", family: "latina" },
  { tag: "samba", label: "Samba", family: "latina" },
  { tag: "reggaeton", label: "Reguetón", family: "urbana" },
  { tag: "hyperpop", label: "Hyperpop", family: "pop" },
  { tag: "cumbia", label: "Cumbia", family: "latina" },
  { tag: "bachata", label: "Bachata", family: "latina" },
  { tag: "folklore", label: "Música tradicional", family: "folk" },
  { tag: "merengue", label: "Merengue", family: "latina" },
  { tag: "bolero", label: "Bolero", family: "latina" },
  { tag: "phonk", label: "Phonk", family: "electronica" },
  { tag: "drill", label: "Drill", family: "urbana" },
  { tag: "afrobeats", label: "Afro pop", family: "urbana" },
  { tag: "dembow", label: "Dembow", family: "urbana" },
];

export const findGenre = (tag: string) => GENRES.find((g) => g.tag === tag.toLowerCase());
export const genreLabel = (tag: string) => findGenre(tag)?.label ?? tag;
export const genreHue = (tag: string) => FAMILIES.find((f) => f.id === findGenre(tag)?.family)?.hue ?? 275;
export const genreHref = (tag: string) => `/explorar/${encodeURIComponent(tag)}`;

// Para buscar géneros: sin tildes, mayúsculas ni signos ("musica" encuentra "Música clásica")
export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, " ")
    .trim();
