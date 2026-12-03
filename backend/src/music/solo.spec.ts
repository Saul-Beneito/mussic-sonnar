import { cuts, mainArtist, type Listeners } from './solo.js';

// Oyentes reales de Last.fm (24/11/2026)
const REAL: Record<string, number> = {
  'Carolina Durante': 70767, 'Barry B': 38390, 'Carolina Durante, Barry B': 2, 'Barry B, Carolina Durante': 609, Barryb: 50,
  'Kase.O': 72507, Rozalén: 54105, 'Kase.O, Rozalén': 61,
  LISA: 2111275, ROSALÍA: 1965424, 'LISA, ROSALÍA': 21403,
  Extremoduro: 189029, 'Albert Pla': 61799, 'Extremoduro, Albert Pla': 168,
  'Bruno Mars': 5513070, 'Anderson .Paak': 1192541, 'Silk Sonic': 13422, 'Bruno Mars, Anderson .Paak, Silk Sonic': 62690,
  'Bad Bunny': 2779604, 'J Balvin': 1966310, 'Bad Bunny & J Balvin': 421,
  Bizarrap: 976256, Quevedo: 426783, 'Bizarrap & Quevedo': 4380,
  'Kali Uchis': 3263886, 'KAROL G': 1579308, 'Kali Uchis x Karol G': 1,
  'Tyler, The Creator': 4572842, Tyler: 23402, 'The Creator': 3063, 'Tyler, the Creator, Kali Uchis': 900,
  'Earth, Wind & Fire': 3114494, Earth: 337833, Wind: 26348, Fire: 31417, 'The Emotions': 400000, 'Earth, Wind & Fire, The Emotions': 5000,
  'hey, nothing': 255173, Hey: 314026, Nothing: 440947,
  'Oh, Sleeper': 192238, OH: 3880, Sleeper: 318913,
  'Simon & Garfunkel': 3561962, Simon: 63137, Garfunkel: 2394,
  'Lole Y Manuel': 131385, Lole: 5255, Manuel: 211358,
  'Crosby, Stills, Nash & Young': 1419693, Crosby: 6048, Nash: 52747, Young: 19340,
  'Albert Hammond, Jr.': 455039, 'Albert Hammond': 510700, 'JR.': 5833,
  'Robert Plant & Alison Krauss': 184045, 'Robert Plant': 775799, 'Alison Krauss': 580706,
  'AC/DC': 4711256, AC: 170542, Dc: 160393,
  'Ella & Louis': 7081, Ella: 78210, Louis: 21447,
  'Wisin & Yandel': 942664, Wisin: 488673, Yandel: 534798,
  'Fito & Fitipaldis': 126082, Disclosure: 2619470, 'London Grammar': 952838,
  'Macklemore & Ryan Lewis': 2489970, Macklemore: 1666234, 'Ryan Lewis': 3334,
};
// Correcciones que hace Last.fm
const FIX: Record<string, string> = { fito: 'Fito & Fitipaldis', fitipaldis: 'Fito & Fitipaldis', 'disclosure, london grammar': 'Disclosure', barryb: 'Barryb' };
const byLower = new Map(Object.entries(REAL).map(([n, l]): [string, Listeners] => [n.toLowerCase(), { name: n, listeners: l }]));
const listeners = async (n: string) => byLower.get((FIX[n.toLowerCase()] ?? n).toLowerCase()) ?? null;
const main = (n: string) => mainArtist(n, listeners);

describe('cortar un nombre', () => {
  it('por cada separador', () => {
    expect(cuts('Tyler, The Creator, Kali Uchis').map((c) => [c.head, c.tail])).toEqual([
      ['Tyler', 'The Creator'],
      ['Tyler, The Creator', 'Kali Uchis'],
    ]);
    expect(cuts('Dan + Shay')).toEqual([]);
    expect(cuts('Nirvana')).toEqual([]);
  });
});

describe('colaboraciones', () => {
  it.each([
    ['Carolina Durante, Barry B', 'Carolina Durante'],
    ['Carolina Durante,BarryB', 'Carolina Durante'],
    ['Barry B, Carolina Durante', 'Barry B'],
    ['Kase.O, Rozalén', 'Kase.O'],
    ['LISA, ROSALÍA', 'LISA'],
    ['Extremoduro, Albert Pla', 'Extremoduro'],
    ['Extremoduro feat. Albert Pla', 'Extremoduro'],
    ['Bruno Mars, Anderson .Paak, Silk Sonic', 'Bruno Mars'],
    ['Bad Bunny & J Balvin', 'Bad Bunny'],
    ['Bizarrap & Quevedo', 'Bizarrap'],
    ['Kali Uchis x KAROL G', 'Kali Uchis'],
    ['Tyler, the Creator, Kali Uchis', 'Tyler, The Creator'],
    ['Earth, Wind & Fire, The Emotions', 'Earth, Wind & Fire'],
    ['Disclosure, London Grammar', 'Disclosure'],
  ])('%s → %s', async (name, expected) => expect(await main(name)).toBe(expected));
});

describe('grupos y dúos que se quedan como están', () => {
  it.each([
    'Earth, Wind & Fire', 'Tyler, The Creator', 'hey, nothing', 'Oh, Sleeper', 'Simon & Garfunkel', 'Lole y Manuel', 'Crosby, Stills, Nash & Young',
    'Albert Hammond, Jr.', 'Robert Plant & Alison Krauss', 'AC/DC', 'Ella & Louis', 'Wisin & Yandel', 'Fito & Fitipaldis', 'Macklemore & Ryan Lewis', 'Nirvana', 'Grupo, Desconocido',
  ])('%s', async (name) => expect(await main(name)).toBeNull());
});
