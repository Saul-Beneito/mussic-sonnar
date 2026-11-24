import { arrange, type MoreSection } from '../recommendations/more.js';
import { levelFor, points } from '../recommendations/level.js';
import { detectArtist, titleLanguage, type ArtistLanguages } from './detect.js';
import { makeFilter } from './language.service.js';

const ES = ['Vino Tinto', 'La Raja De Tu Falda', 'Como Camarón', 'Partiendo La Pana', 'Me Falta El Aliento', 'Tu Calorro', 'Pastillas de Freno', 'El Run Run'];
const EN = ['Smells Like Teen Spirit', 'Come As You Are', 'Heart-Shaped Box', 'The Man Who Sold the World', 'All Apologies', 'Something in the Way', 'About a Girl'];
const CA = ['La gent que estimo', 'Ens hem fet grans', 'Al mar!', 'Les coses senzilles', 'Benvolgut', 'En la que el Bernat se’t troba', 'Els guapos són els raros', 'Ai, Dolors'];
const EU = ['Oihu', 'Ikasten', 'Maite zaitut baina ez zaitut behar', 'Euritan dantzan', 'Aske maitte', 'Gabak zerueri begire', 'Loretxoa', 'Mila doinu aidien', 'Zeu, zeu, zeu!', 'Itsasoa gara', 'Zenbat min'];

describe('idioma de un artista', () => {
  it('por sus títulos', () => {
    expect(detectArtist(ES, []).main).toBe('es');
    expect(detectArtist(EN, []).main).toBe('en');
    expect(detectArtist(CA, []).main).toBe('ca');
    expect(detectArtist(EU, []).main).toBe('eu');
  });

  it('el país no es el idioma: un grupo español que canta en inglés', () => {
    expect(detectArtist(EN, ['spanish', 'indie', 'spain']).main).toBe('en');
  });

  it('japonés y coreano por alfabeto o etiqueta, aunque haya títulos en inglés', () => {
    expect(detectArtist(['夜に駆ける', 'アイドル', 'Idol', '群青'], []).main).toBe('ja');
    expect(detectArtist(['Pretender', 'Mixed Nuts', 'Cry Baby', 'Subtitle'], ['j-pop', 'japanese'])).toEqual({ main: 'ja', others: [] });
    expect(detectArtist(['Группа крови', 'Пачка сигарет', 'Кукушка'], []).main).toBe('ru');
  });

  it('instrumental por etiquetas', () => {
    expect(detectArtist(['An Ending', 'Deep Blue Day', 'Under Stars', 'Weightless'], ['ambient', 'electronic']).main).toBe('zxx');
    expect(detectArtist(EN, ['grunge', 'rock']).main).toBe('en');
  });

  it('una etiqueta suelta no lo hace instrumental, ni un título suelto lo hace bilingüe', () => {
    expect(detectArtist(EN, ['shoegaze', 'post-punk', 'drone']).main).toBe('en');
    expect(detectArtist([...ES, 'The Girl'], [])).toEqual({ main: 'es', others: [] });
  });

  it('una etiqueta de región no basta si canta en español', () => {
    const punk = ['Oso panda', 'El 4k Se Llevó a Mi Chica', 'Besos gaztetxeros', 'Marido y mujerta', 'El Problema Vasco', 'Mis hijos me escupen', 'Gora España', 'Modo Dios'];
    expect(detectArtist(punk, ['punk', 'basque', 'spanish']).main).toBe('es');
    expect(detectArtist(['Vuelta a empezar', 'Ella es un espectro', 'La noche y tú', 'Los huesos', 'Hay bulla', 'Tu adicción'], ['galiza', 'punk']).main).toBe('es');
  });

  it('gallego y catalán no se cuentan también como español por las palabras que comparten', () => {
    const gl = ['Muiñeira de Chantada', 'O meu amor mariñeiro', 'Corpiño xeitoso', 'A miña guitarra', 'Canción do leiteiro', 'Non sei', 'Unha noite na eira do trigo', 'Vida e mar'];
    expect(detectArtist(gl, ['galiza', 'folk'])).toEqual({ main: 'gl', others: [] });
    const ca = ['El riu', 'El pianista', 'El far del sud', 'El dia gris', 'Els teus somnis', "S'ha mort l'home més vell", 'Que bonic', 'La nit de Sant Joan'];
    expect(detectArtist(ca, ['catalan', 'pop'])).toEqual({ main: 'ca', others: [] });
  });

  it('reguetón con títulos en jerga es español', () => {
    const t = ['DtMF', 'Neverita', 'La Romana', 'Moscow Mule', 'Callaita', 'Vete', 'MIA', 'La Santa', 'Tarot', 'Yonaguni', 'Diles', 'Un Ratito'];
    expect(detectArtist(t, ['reggaeton', 'trap', 'latin']).main).toBe('es');
  });

  it('sin datos no se inventa', () => {
    expect(detectArtist([], [])).toEqual({ main: null, others: [] });
    expect(detectArtist(['Xqz'], []).main).toBeNull();
  });
});

describe('idioma de un título', () => {
  it.each([
    ['Come As You Are', 'en'],
    ["Je ne t'aime plus", 'fr'],
    ['Construção', 'pt'],
    ['Mañana', 'es'],
    ['Bailando (feat. Sean Paul) [English Version]', 'es'],
    ['Maite zaitut', 'eu'],
  ])('%s → %s', (t, l) => expect(titleLanguage(t)).toBe(l));
  it('según el idioma del artista', () => {
    expect(titleLanguage('A miña guitarra', 'gl')).not.toBe('es');
    expect(titleLanguage('El meu dia', 'ca')).not.toBe('es');
    expect(titleLanguage('El corazón de mi mujer', 'ca')).toBe('es');
  });
  it.each(['Lithium', 'Saoko', 'Solo', 'No'])('%s no está claro', (t) => expect(titleLanguage(t)).toBeNull());
});

describe('filtro', () => {
  const found = new Map<string, ArtistLanguages>([
    ['shakira', { main: 'es', others: ['en'] }],
    ['nirvana', { main: 'en', others: [] }],
    ['yoasobi', { main: 'ja', others: [] }],
    ['eno', { main: 'zxx', others: [] }],
    ['raro', { main: null, others: [] }],
  ]);
  it('artistas: si cantan en alguno de los elegidos; sin datos, no', () => {
    const f = makeFilter(['en'], found);
    expect(['Shakira', 'Nirvana', 'YOASOBI', 'Raro', 'Otro'].map(f.artist)).toEqual([true, true, false, false, false]);
    expect(makeFilter(['es', 'ja'], found).artist('YOASOBI')).toBe(true);
  });
  it('canciones: cuenta el título si está claro; si no, el idioma principal', () => {
    const es = makeFilter(['es'], found);
    expect(es.track('Shakira', 'She Wolf')).toBe(false);
    expect(es.track('Shakira', 'Chantaje')).toBe(true);
    expect(makeFilter(['en'], found).track('Shakira', 'She Wolf')).toBe(true);
    expect(makeFilter(['ja'], found).track('YOASOBI', 'The Blessing of My Heart')).toBe(true);
    expect(makeFilter(['en'], found).track('Eno', 'The Big Ship')).toBe(false);
    expect(makeFilter(['zxx'], found).track('Eno', 'The Big Ship')).toBe(true);
  });
});

describe('niveles', () => {
  it('más datos, más recomendaciones', () => {
    const p = points({ artists: 5, tracks: 2, genres: 3, likes: 4, dislikes: 2 });
    expect(p).toBe(22);
    expect(levelFor(0)).toMatchObject({ level: 1, missing: 12 });
    expect(levelFor(p)).toMatchObject({ level: 2, missing: 8, from: 12, next: 30 });
    expect(levelFor(500)).toMatchObject({ level: 5, missing: null, next: null });
    const limits = [0, 12, 30, 60, 110].map((x) => levelFor(x).limits);
    for (const k of Object.keys(limits[0]) as (keyof (typeof limits)[0])[]) {
      for (let i = 1; i < limits.length; i++) expect(limits[i][k]).toBeGreaterThan(limits[i - 1][k]);
    }
  });
});

describe('repartir secciones', () => {
  const section = (id: string, kind: MoreSection['kind'], names: string[]): MoreSection =>
    ({ id, title: id, subtitle: '', kind, items: names.map((name) => ({ name, artist: `De ${name}`, image: null, reason: '' })) }) as unknown as MoreSection;
  it('no repite, quita las cortas y alterna tipos', () => {
    const out = arrange(
      [section('a', 'ARTIST', ['1', '2', '3', '4']), section('b', 'ARTIST', ['4', '5', '6', '7']), section('c', 'TRACK', ['x', 'y', 'z']), section('d', 'ARTIST', ['1', '2', '8'])],
      { artists: ['1'], tracks: [], albums: [] },
      10,
    );
    expect(out.map((s) => s.id)).toEqual(['a', 'c', 'b']);
    expect(out[0].items.map((i) => i.name)).toEqual(['2', '3', '4']);
    expect(out[2].items.map((i) => i.name)).toEqual(['5', '6', '7']);
  });
  it('primero una de cada clase', () => {
    const out = arrange(
      [section('radio:a', 'TRACK', ['1', '2', '3']), section('radio:b', 'TRACK', ['4', '5', '6']), section('porque:a', 'ARTIST', ['1', '2', '3']), section('porque:b', 'ARTIST', ['4', '5', '6']), section('calma', 'TRACK', ['7', '8', '9'])],
      { artists: [], tracks: [], albums: [] },
      4,
    );
    expect(out.map((s) => s.id)).toEqual(['radio:a', 'porque:a', 'calma', 'porque:b']);
  });
});
