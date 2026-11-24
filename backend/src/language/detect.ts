import { francAll } from 'franc';

// En qué idioma canta un artista. Ninguna API lo dice, así que se deduce de los títulos de sus canciones
// (muchos juntos dan un texto fiable) y, para japonés, coreano, euskera o gallego, también de sus etiquetas.

export const INSTRUMENTAL = 'zxx'; // código estándar para "sin contenido lingüístico"

// Código → código de 3 letras de franc ('' = se detecta aparte)
const LANGUAGE_CODES = {
  es: 'spa', en: 'eng', ca: 'cat', gl: 'glg', eu: '', pt: 'por', fr: 'fra', it: 'ita', de: 'deu', nl: 'nld', sv: 'swe', is: '', pl: 'pol', tr: 'tur',
  ru: '', uk: '', el: '', ja: '', ko: '', zh: '', ar: '', he: '', hi: '', [INSTRUMENTAL]: '',
} as const;
export type Language = keyof typeof LANGUAGE_CODES;
export const LANGUAGES = Object.keys(LANGUAGE_CODES) as [Language, ...Language[]];

export interface ArtistLanguages {
  main: Language | null; // null = no se sabe
  others: Language[]; // en los que también canta bastante
}

const FROM_FRANC = new Map(Object.entries(LANGUAGE_CODES).flatMap(([code, f]): [string, Language][] => (f ? [[f, code as Language]] : [])));
const ONLY = [...FROM_FRANC.keys()];

// Alfabetos propios: no hay duda
const SCRIPTS: [Language, RegExp][] = [
  ['ko', /\p{Script=Hangul}/u],
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ['zh', /\p{Script=Han}/u],
  ['uk', /[іїєґ]/iu],
  ['ru', /\p{Script=Cyrillic}/u],
  ['ar', /\p{Script=Arabic}/u],
  ['he', /\p{Script=Hebrew}/u],
  ['hi', /\p{Script=Devanagari}/u],
  ['el', /\p{Script=Greek}{3}/u],
];

// Etiquetas que dicen el idioma. Las de país no valen: Hinds es "spanish" y canta en inglés.
const TAG_LANGUAGE: [Language, RegExp][] = [
  ['ja', /^(j-?pop|j-?rock|japanese( .*)?|jpop|jrock|anime|visual kei|city pop|vocaloid|shibuya-kei|enka)$/],
  ['ko', /^(k-?pop|kpop|korean( .*)?|k-?indie|k-?rap|k-?hiphop|khh|k-?rock)$/],
  ['zh', /^(c-?pop|mandopop|cantopop|chinese( .*)?|taiwanese( .*)?)$/],
  // Estas cuatro a veces solo dicen de dónde es el grupo: se contrastan con los títulos
  ['eu', /^(euskera|euskal.*|basque|euskara|rock radical vasco|euskadi)$/],
  ['gl', /^(galego|gallego|galician|musica galega|galiza)$/],
  ['ca', /^(catala|catalan|rock catala|musica catalana|en catala|indie catala|pop catala)$/],
];
// Estilos que se cantan en español casi siempre: sus títulos, llenos de jerga, parecen italianos o portugueses
const SPANISH_STYLE = /^(reggaeton|latin trap|trap latino|bachata|corridos.*|regional mexicano?|musica mexicana|flamenco|nuevo flamenco|rock en espanol|neoperreo|urbano latino|puerto rico)$/;
const PORTUGUESE_TAG = /^(brazil.*|brasil.*|portug.*|funk carioca|mpb|sertanejo|fado)$/;
const INSTRUMENTAL_TAG = /^(instrumental.*|ambient|dark ambient|drone|classical|contemporary classical|modern classical|piano|solo piano|baroque|neoclassical|neo-classical|field recordings)$/;

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// "Bailando (feat. X) - Remastered 2011" → "Bailando"
export const cleanTitle = (t: string) =>
  t
    .replace(/\s*[([].*?[)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/\s+(feat|ft)\.? .*$/i, '')
    .trim();

// Palabras que delatan el idioma de UN título. Peso 2: solo existen en ese idioma; peso 1: casi.
const words = (strong: string, weak = '') => new Map([...weak.split(' ').map((w): [string, number] => [plain(w), 1]), ...strong.split(' ').map((w): [string, number] => [plain(w), 2])]);
const CUES: Partial<Record<Language, Map<string, number>>> = {
  es: words(
    'el los las una del muy mi mis tus yo eres soy estoy esta este eso nunca siempre cuando donde porque quiero quieres tengo tienes corazon noche noches vida amor mujer hombre cielo fuego loca loco beso besos dia dias hoy mañana nada todo todos sin hasta como bien mas dos tres nuestra nuestro ella hijo hija mundo dios muerte verdad cancion gracias adios bailar bailando',
    'la de que y en con por para tu te me se no si es un a lo al le',
  ),
  en: words(
    "the of and you your my i'm i'll it's don't can't won't is are was with for from this that what when where how who love night life heart girl boy baby time never always all away down out up back like got want need know feel good bad dead black blue world people home new old over under we they she he her his be been have",
    'in on to it me no so at by or do go',
  ),
  pt: words('nao voce voces meu minha meus minhas uma em eu pra pro coracao mulher saudade saudades sou tudo quem noite dia ate ela ele isso agora amanha voce mundo deus', 'do da dos das no na de que e um os as o a com por amor'),
  fr: words("le les des du une et je est dans pour mon ma mes pas sur avec toi moi nous vous elle qui c'est j'ai l'amour d'amour nuit jour vie coeur jamais toujours tout tous sans chez ou aux petite petit femme homme monde ciel", 'la de un en tu se si me a ce'),
  it: words("il lo gli di che non per mio mia una della del dei sono ti sei cosa quando dove sempre mai notte vita cuore amore tutto tutti senza mondo cielo questo questa niente c'e l'amore piu anche", 'la e un io me tu si con le ma da in a'),
  de: words('der die das und ich du nicht ein eine ist mit von fur mein dein auf wir sie er es nur noch wenn wie was alles leben liebe nacht herz welt immer zu zum im dem den kein keine ohne uber mich dich', 'so in am an wo'),
  ca: words("els amb que's quan sempre mai nit vida cor aquesta aquest meu meva teu teva teus tots res fins dels pel pels l'amor d'amor d'un soc ets som molt avui dema", 'i la el per una un de no si en a tu'),
  eu: words('eta da dut naiz zara zaitut bat gara ez nire zure gure maite baina dago dira zen egin gabe hemen kanta herria haizea zuekin dena izan gora dantza bizi izarren'),
  gl: words('unha non xa miña teño meu galega galego galicia noite foliada muiñeira alala xota rapaza rapaz lua mar', 'da do na no e a o de que os as'),
};
const BASQUE = /tz|tx|rri\b|zk|[aeiou]ak\b|aren\b|ekin\b|etan\b|tzen\b|ezin\b|koa\b/;
const MARKS: [Language, RegExp][] = [
  ['es', /[ñ¿¡]/i],
  ['pt', /[ãõ]|ç[ãõ]/i],
  ['de', /[ßẞ]/],
  ['pl', /[łżźćśęą]/i],
  ['tr', /[ğış]/i],
  ['is', /[þð]/i],
  ['ca', /l·l/i],
];

// Palabras que el catalán, el gallego y el euskera comparten con sus vecinos: "El riu" no es español
const SHARED: Partial<Record<Language, Set<string>>> = {
  ca: new Set('el la del de un una amor vida dia tres tu mi no si es que com al per en a se te me lo avui tot sol mar o d e i ni jour petit aux des tous en sur toi moi dos le les in on do go at so it by to'.split(' ')),
  gl: new Set('el del de un amor vida dia dias nada todo todos como mundo este esta tres dos mas nunca corazon cancion bailar bailando amor verdad que se me te lo a por para en no na do da dos das o os as e un co le la al es noite loca loco hasta adios mi tu con si sin una muerte'.split(' ')),
  eu: new Set('da eta bat ez in on gara do'.split(' ')),
};
// Parecidos: en un artista gallego, una palabra "portuguesa" o "italiana" es gallega
const NEIGHBOURS: Partial<Record<Language, Language[]>> = { gl: ['pt', 'it'] };

// El idioma de un título, solo si está claro. Con el idioma del artista (`home`), las palabras que ese idioma
// comparte con los demás no cuentan.
export function titleLanguage(title: string, home: Language | null = null): Language | null {
  const t = cleanTitle(title);
  for (const [lang, re] of SCRIPTS) if (re.test(t)) return lang;
  // La ñ también es gallega y vasca
  for (const [lang, re] of MARKS) if (re.test(t) && !(lang === 'es' && (home === 'gl' || home === 'eu') && !/[¿¡]/.test(t))) return lang;
  const shared = home ? SHARED[home] : undefined;
  const near = home ? (NEIGHBOURS[home] ?? []) : [];
  const own = home ? CUES[home] : undefined;
  const tokens = plain(t).split(/[^\p{L}'ñ]+/u).filter(Boolean);
  const scores = Object.entries(CUES)
    .filter(([lang]) => !near.includes(lang as Language))
    .map(([lang, cue]): [Language, number] => [lang as Language, tokens.reduce((s, w) => s + (lang !== home && (shared?.has(w) || own?.has(w)) ? 0 : (cue!.get(w) ?? 0)), 0)])
    .sort((a, b) => b[1] - a[1]);
  const [best, second] = scores;
  // Al menos una palabra inequívoca y ventaja sobre el siguiente
  return best[1] >= 2 && best[1] >= second[1] + 2 ? best[0] : null;
}

export function detectArtist(rawTitles: string[], rawTags: string[]): ArtistLanguages {
  const tags = rawTags.map((t) => plain(t).trim());
  const titles = [...new Map(rawTitles.map(cleanTitle).filter((t) => t.length > 1).map((t) => [plain(t) || t, t])).values()];
  const { main, also } = mainLanguage(titles, tags);

  // Otros idiomas en los que está claramente al menos un tercio de sus títulos (a un artista de reguetón con
  // algún título en inglés no se le cuenta el inglés)
  const clear = titles.flatMap((t) => titleLanguage(t, main) ?? []);
  const count = new Map<Language, number>();
  clear.forEach((l) => count.set(l, (count.get(l) ?? 0) + 1));
  const others = [...count].filter(([l, n]) => l !== main && n >= 4 && n / clear.length >= 0.34).map(([l]) => l);
  if (also && also !== main && !others.includes(also)) others.push(also);

  // Sin voz: "instrumental" entre sus tres etiquetas principales, o que lo principal sea ambient, clásica...
  // (una sola de esas etiquetas más abajo no basta: muchos grupos de shoegaze tienen "ambient")
  const top = tags.slice(0, 3);
  const instrumental = top.some((t) => t.startsWith('instrumental')) || INSTRUMENTAL_TAG.test(top[0] ?? '') || top.filter((t) => INSTRUMENTAL_TAG.test(t)).length >= 2;
  if (instrumental) return { main: INSTRUMENTAL, others: [] };
  // Los títulos en japonés o coreano a menudo están en inglés: no significa que canten en inglés
  return { main, others: main === 'ja' || main === 'ko' || main === 'zh' ? others.filter((l) => l !== 'en') : others };
}

// Señales propias en un título frente al español (para saber si un grupo vasco, gallego o catalán canta en su lengua)
const OWN: Partial<Record<Language, (t: string) => boolean>> = {
  eu: (t) => BASQUE.test(plain(t)) || plain(t).split(/[^\p{L}]+/u).some((w) => CUES.eu!.has(w)),
  gl: (t) => plain(t).startsWith('o ') || plain(t).split(/[^\p{L}]+/u).some((w) => CUES.gl!.get(w) === 2 || GALICIAN.has(w)),
  ca: (t) => /(^|\s)[dlmnst][’'´]\p{L}|ç|l·l|tge|ny\b|ix\b/iu.test(t) || plain(t).split(/[^\p{L}]+/u).some((w) => CUES.ca!.get(w) === 2 || w === 'i' || w === 'les' || w === 'amb'),
};
const GALICIAN = new Set('e os do da das na nas coa co cos unha nom teu tua noites hoxe xota rua ti ola lume chove nena neno che chas quen moito moita deus voa vai'.split(' '));
// Y palabras sueltas del español que no existen en esa lengua
const SPANISH: Partial<Record<Language, Set<string>>> = {
  eu: new Set('el la los las y yo del de un una mi en por con le'.split(' ')),
  gl: new Set('el la los las y yo'.split(' ')),
  ca: new Set('y yo los las pa'.split(' ')),
};

interface Main {
  main: Language | null;
  also?: Language; // también canta en este
}

// El idioma de una etiqueta de región, salvo que los títulos digan claramente que canta en español
function regional(lang: Language, titles: string[]): Main {
  const own = titles.filter(OWN[lang]!).length;
  const spanish = titles.filter((t) => !OWN[lang]!(t) && (titleLanguage(t, lang) === 'es' || plain(t).split(/[^\p{L}]+/u).some((w) => SPANISH[lang]!.has(w)))).length;
  if (spanish < 3 || spanish <= own) return { main: lang };
  return { main: 'es', also: own >= 4 && own / titles.length >= 0.13 ? lang : undefined };
}

function mainLanguage(titles: string[], tags: string[]): Main {
  for (const [lang, re] of SCRIPTS) {
    const n = titles.filter((t) => re.test(t)).length;
    // Los kanji sueltos también son japoneses si hay algo de kana
    if (n >= 2 && n / titles.length >= 0.25) return { main: lang === 'zh' && titles.some((t) => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t)) ? 'ja' : lang };
  }
  const tagged = TAG_LANGUAGE.find(([, re]) => tags.slice(0, 8).some((t) => re.test(t)))?.[0] ?? null;
  if (tagged === 'ja' || tagged === 'ko' || tagged === 'zh') return { main: tagged };

  if (titles.length >= 4) {
    const basque = titles.filter((t) => BASQUE.test(plain(t)) || plain(t).split(/[^\p{L}]+/u).some((w) => CUES.eu!.has(w))).length / titles.length;
    const unmistakable = titles.filter((t) => /tz|tx|[aeiou]ak\b|etan\b|ekin\b|\b(zaitut|dut|naiz|zara|baina|gara|maite|zeu|nire|gure|bihotz|herria|dantzan)\b/.test(plain(t))).length / titles.length;
    if (basque >= 0.4 && unmistakable >= 0.2) return { main: 'eu' };
  }
  if (tagged === 'eu') return regional('eu', titles);

  const text = titles.join('. ').toLowerCase();
  if (titles.length < 4 || text.length < 30) return { main: tagged ?? (titles.length ? titleLanguage(titles.join(' ')) : null) };
  const ranking = francAll(text, { only: ONLY, minLength: 3 }).flatMap(([c]) => FROM_FRANC.get(c) ?? []);

  // El gallego se confunde con español y portugués: hace falta una señal propia
  const galician = titles.filter((t) => plain(t).split(/[^\p{L}ñ]+/u).some((w) => CUES.gl!.get(w) === 2)).length / titles.length;
  const best = ranking.find((l) => l !== 'gl' || tagged === 'gl' || galician >= 0.12) ?? null;
  if (tagged === 'gl' && (best === 'gl' || best === 'es' || best === 'pt' || best === 'it' || best === 'ca')) return regional('gl', titles);
  if (tagged === 'ca' && (best === 'ca' || best === 'es' || best === 'pt' || best === 'it' || best === 'fr')) return regional('ca', titles);
  const latin = best === 'it' || best === 'ca' || best === 'gl' || best === 'fr' || best === 'pt';
  if (latin && tags.some((t) => SPANISH_STYLE.test(t)) && !tags.some((t) => PORTUGUESE_TAG.test(t) || /^(italian.*|french.*|francais.*)$/.test(t))) return { main: 'es' };
  // Muchos títulos sueltos (nombres propios, siglas) confunden al detector: si los títulos claros dicen otra cosa, mandan
  if (best) {
    const count = new Map<Language, number>();
    for (const t of titles) {
      const l = titleLanguage(t, best);
      if (l) count.set(l, (count.get(l) ?? 0) + 1);
    }
    const [top, n] = [...count].sort((x, y) => y[1] - x[1])[0] ?? [best, 0];
    if (top !== best && n >= 5 && n >= 3 * (count.get(best) ?? 0)) return { main: top, also: best };
  }
  return { main: best };
}
