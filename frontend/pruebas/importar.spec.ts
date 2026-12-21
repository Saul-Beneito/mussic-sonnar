// Pruebas de los lectores de archivos de música: npm test (usa el Vitest del backend)
import { deflateRawSync } from 'node:zlib';
import { listenBatches, parseLines, readImportFiles } from '../src/lib/importar';
import { cleanVideoTitle, fileKind } from '../src/lib/importar-servicios';

type E = [string, string | Buffer, boolean?];
function zip(entries: E[]) {
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let off = 0;
  for (const [name, text, store] of entries) {
    const n = Buffer.from(name);
    const raw = Buffer.from(text as string);
    const data = store ? raw : deflateRawSync(raw);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(store ? 0 : 8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(store ? 0 : 8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, n, data); dir.push(c, n); off += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, d, e]);
}
type Leido = Awaited<ReturnType<typeof readImportFiles>>;
const f = (data: string | Buffer, name: string) => new File([data as BlobPart], name);
const A = (r: Leido) => r.artists.map((a) => `${a.name}:${a.count}`);
const T = (r: Leido) => r.tracks.map((a) => `${a.artistName}/${a.name}:${a.count}`);
const L = (r: Leido) => r.listens.map((a) => `${a.artistName}/${a.name}:${a.plays}`);
const play = (a: string, t: string, ms = 60000) => ({ endTime: 'x', artistName: a, trackName: t, msPlayed: ms });

describe('Spotify', () => {
  const basic = zip([
    ['Spotify Account Data/StreamingHistory_music_0.json', JSON.stringify([...Array(5).fill(play('Extremoduro', 'So payaso')), play('Marea', 'Saltos', 5000), play('Unknown Artist', 'x')])],
    ['Spotify Account Data/StreamingHistory_podcast_0.json', JSON.stringify([play('Podcast', 'ep')])],
    ['Spotify Account Data/YourLibrary.json', JSON.stringify({ tracks: [{ artist: 'Nirvana', track: 'Lithium' }], artists: [{ name: 'Slowdive' }] }), true],
    ['Spotify Account Data/Playlist1.json', JSON.stringify({ playlists: [{ items: [{ track: { trackName: 'Alison', artistName: 'Slowdive' } }, { track: null }] }] })],
    ['Spotify Account Data/Payments.json', 'esto no es json'],
  ]);
  it('zip', async () => {
    const r = await readImportFiles([f(basic, 'my_spotify_data.zip')]);
    expect(r.service).toBe('SPOTIFY');
    expect(A(r)).toEqual(['Slowdive:23', 'Nirvana:10', 'Extremoduro:5']);
    // Escuchas: ni lo guardado, ni las playlists, ni lo que se saltó
    expect(L(r)).toEqual(['Extremoduro/So payaso:5']);
  });
  it('historial completo no cuenta dos veces', async () => {
    const ext = [{ ms_played: 200000, master_metadata_track_name: 'Salir', master_metadata_album_artist_name: 'Extremoduro' }, { ms_played: 200000, master_metadata_track_name: null }];
    expect(A(await readImportFiles([f(JSON.stringify(ext), 'Streaming_History_Audio_2020_0.json'), f(JSON.stringify([play('Extremoduro', 'Salir')]), 'StreamingHistory0.json')]))).toEqual(['Extremoduro:1']);
    expect(A(await readImportFiles([f(JSON.stringify(ext), 'renombrado.json')]))).toEqual(['Extremoduro:1']);
  });
});

describe('Apple Music', () => {
  const daily = 'Country,Track Identifier,Media type,Date Played,Hours,Play Duration Milliseconds,End Reason Type,Source Type,Play Count,Skip Count,Ignore For Recommendations,Track Reference,Track Description\r\nES,1,AUDIO,20260101,"10, 11",400000,X,Y,2,0,,1,"Nirvana - Come As You Are"\r\nES,2,AUDIO,20260101,10,5000,X,Y,0,1,,2,"Marea - Saltos"\r\nES,3,AUDIO,20260101,10,90000,X,Y,1,0,,3,"Earth, Wind & Fire - September - Live"\r\n';
  const activity = 'Album Name,Song Name,Container Artist Name,Play Duration Milliseconds\nX,Come As You Are,Nirvana,400000\n';
  const likes = 'Preference,Created,Last Modified,Item Reference,Item Description\nLIKE,x,x,1,"Slowdive - Alison"\nDISLIKE,x,x,2,"Coldplay - Yellow"\n';
  const lib = JSON.stringify([{ 'Content Type': 'Song', 'Track Identifier': 1, Title: 'Lithium', Artist: 'Nirvana', 'Track Play Count': 7, 'Track Like Rating': 'liked' }]);
  const inner = zip([
    ['Apple_Media_Services/Apple Music Activity/Apple Music - Play History Daily Tracks.csv', daily],
    ['Apple_Media_Services/Apple Music Activity/Apple Music Play Activity.csv', activity],
    ['Apple_Media_Services/Apple Music Activity/Apple Music Likes and Dislikes.csv', likes],
    ['Apple_Media_Services/Apple Music Activity/Apple Music Library Tracks.json.zip', zip([['Apple Music Library Tracks.json', lib]])],
    ['Apple_Media_Services/Stores Activity/Store Transaction History.csv', 'Artist,Title\nX,Y\n'],
  ]);
  it('copia de datos con zips dentro de zips', async () => {
    const r = await readImportFiles([f(zip([['Apple Media Services information.zip/x.txt', 'x'], ['a/Apple_Media_Services.zip', inner]]), 'Apple.zip')]);
    expect(r.service).toBe('APPLE');
    // daily (2) + biblioteca (3) + me gusta en la biblioteca (10); sin sumar las 7 escuchas otra vez
    expect(A(r)).toEqual(['Nirvana:15', 'Slowdive:10', 'Earth, Wind & Fire:1']);
    expect(T(r)).toContain('Earth, Wind & Fire/September - Live:1');
    expect(A(r).join()).not.toMatch(/Coldplay|Marea|X:/);
    expect(L(r)).toEqual(['Nirvana/Come As You Are:2', 'Earth, Wind & Fire/September - Live:1']);
  });
  it('solo la actividad o solo la biblioteca', async () => {
    expect(A(await readImportFiles([f(activity, 'Apple Music Play Activity.csv')]))).toEqual(['Nirvana:1']);
    const onlyLib = await readImportFiles([f(lib, 'Apple Music Library Tracks.json')]);
    expect(A(onlyLib)).toEqual(['Nirvana:20']);
    expect(L(onlyLib)).toEqual(['Nirvana/Lithium:7']);
    expect(A(await readImportFiles([f('Track Name,Last Played Date,Is User Initiated\n"Nirvana - Polly",1,true\n', 'Apple Music - Track Play History.csv')]))).toEqual(['Nirvana:1']);
  });
  it('biblioteca .xml', async () => {
    const song = (o: Record<string, string>, extra = '') => `<key>1</key>\n<dict>\n\t<key>Track ID</key><integer>1</integer>${Object.entries(o).map(([k, v]) => `\n<key>${k}</key><${/^\d+$/.test(v) ? 'integer' : 'string'}>${v}</${/^\d+$/.test(v) ? 'integer' : 'string'}>`).join('')}${extra}\n</dict>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Tracks</key><dict>${song({ Name: 'Rock &#38; Roll', Artist: 'Simon &#38; Garfunkel', 'Album Artist': 'Otro', 'Play Count': '97' })}${song({ Name: 'Ep', Artist: 'Locutor', 'Play Count': '5' }, '<key>Podcast</key><true/>')}${song({ Name: 'Alison', Artist: 'Slowdive' }, '<key>Loved</key><true/>')}</dict><key>Playlists</key><array><dict><key>Name</key><string>L</string><key>Playlist Items</key><array><dict><key>Track ID</key><integer>1</integer></dict></array></dict></array></dict></plist>`;
    const r = await readImportFiles([f(xml, 'Biblioteca.xml')]);
    expect(r.service).toBe('APPLE');
    expect(A(r)).toEqual(['Simon & Garfunkel:100', 'Slowdive:13']);
    expect(T(r)[0]).toBe('Simon & Garfunkel/Rock & Roll:100');
    expect(L(r)).toEqual(['Simon & Garfunkel/Rock & Roll:97']);
  });
  it('playlist .txt en UTF-16', async () => {
    const txt = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Nombre\tArtista\tÁlbum\tReproducciones\rVolando voy\tCamarón de la Isla\tX\t4\r', 'utf16le')]);
    const r = await readImportFiles([f(txt, 'Lista.txt')]);
    expect(T(r)).toEqual(['Camarón de la Isla/Volando voy:5']);
    expect(L(r)).toEqual(['Camarón de la Isla/Volando voy:4']);
  });
});

describe('YouTube Music', () => {
  const e = (header: string, title: string, name?: string) => ({ header, title, titleUrl: 'https://x', ...(name ? { subtitles: [{ name, url: 'x' }] } : {}), time: 'x', products: ['YouTube'] });
  const hist = [
    e('YouTube Music', 'Has visto Lithium', 'Nirvana - Topic'), e('YouTube Music', 'Watched Lithium', 'Nirvana - Topic'),
    e('YouTube', 'Has visto Alison', 'Slowdive - Tema'),
    e('YouTube Music', 'Has visto Estopa - Vino Tinto (Videoclip Oficial)', 'EstopaVEVO'),
    e('YouTube Music', 'Has visto Bizcochito (Official Video)', 'ROSALÍA'),
    e('YouTube', 'Has visto Cómo hacer pan', 'Cocina'), e('YouTube', 'Has visto https://www.youtube.com/watch?v=1'), e('YouTube Music', 'Has visto X', 'Release - Topic'),
  ];
  it('zip en español: historial y biblioteca, sin búsquedas', async () => {
    const r = await readImportFiles([f(zip([
      ['Takeout/YouTube y YouTube Music/historial/historial de reproducciones.json', JSON.stringify(hist)],
      ['Takeout/YouTube y YouTube Music/historial/historial de búsquedas.json', JSON.stringify([e('YouTube Music', 'Has buscado x', 'Privado')])],
      ['Takeout/YouTube y YouTube Music/música (biblioteca y subidas)/canciones de la biblioteca musical.csv', 'ID del vídeo,Título de la canción,Título del álbum,Nombre del artista 1\n1,Volando voy,X,Camarón de la Isla\n'],
      ['Takeout/YouTube y YouTube Music/listas de reproducción/x-vídeos.csv', 'ID de vídeo,Fecha\n1,2\n'],
      ['Takeout/YouTube y YouTube Music/comentarios/comentarios.csv', 'Artista\nNo\n'],
    ]), 'takeout.zip')]);
    expect(r.service).toBe('YOUTUBE');
    expect(A(r)).toEqual(['Camarón de la Isla:10', 'Nirvana:2', 'Slowdive:1', 'Estopa:1', 'ROSALÍA:1']);
    expect(T(r)).toEqual(expect.arrayContaining(['Nirvana/Lithium:2', 'Estopa/Vino Tinto:1', 'ROSALÍA/Bizcochito:1']));
    expect(L(r)).toEqual(['Nirvana/Lithium:2', 'Slowdive/Alison:1', 'Estopa/Vino Tinto:1', 'ROSALÍA/Bizcochito:1']);
  });
  it('inglés, y html', async () => {
    const r = await readImportFiles([f(zip([['Takeout/YouTube and YouTube Music/music (library and uploads)/music library songs.csv', 'Video ID,Song Title,Album Title,Artist Name 1,Artist Name 2\n1,Alison,Souvlaki,Slowdive,\n']]), 't.zip')]);
    expect(A(r)).toEqual(['Slowdive:10']);
    const cell = (h: string, t: string, c: string) => `<div class="outer-cell mdl-cell mdl-cell--12-col mdl-shadow--2dp"><div class="mdl-grid"><div class="header-cell mdl-cell mdl-cell--12-col"><p class="mdl-typography--title">${h}<br></p></div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">Has visto <a href="https://music.youtube.com/watch?v=1">${t}</a><br><a href="https://www.youtube.com/channel/1">${c}</a><br>24 nov 2026</div></div></div>`;
    const html = `<html><body>${cell('YouTube Music', 'Rock &amp; Roll', 'Nirvana - Topic')}${cell('YouTube', 'Pan', 'Cocina')}<div class="outer-cell"><p class="mdl-typography--title">YouTube Music<br></p><div class="content-cell">Has visto un vídeo eliminado</div></div>${cell('YouTube Music', 'Alison', 'Slowdive - Topic')}</body></html>`;
    const h = await readImportFiles([f(html, 'historial de reproducciones.html')]);
    expect(h.service).toBe('YOUTUBE');
    expect(T(h)).toEqual(['Nirvana/Rock & Roll:1', 'Slowdive/Alison:1']);
  });
  it('títulos', () => {
    expect(cleanVideoTitle('Lithium (Official Music Video)')).toBe('Lithium');
    expect(cleanVideoTitle('Alison [Lyric Video] (2024 Remaster)')).toBe('Alison');
    expect(cleanVideoTitle('Song (feat. X)')).toBe('Song (feat. X)');
  });
});

describe('listas y errores', () => {
  it('CSV', async () => {
    const r = await readImportFiles([f('\uFEFF"Track URI","Track Name","Album Name","Artist Name(s)"\r\n"u","Lithium, ""live""","A","Nirvana, Otro"\r\n"u","Earfquake","A","Tyler, The Creator"\r\n', 'lista.csv')]);
    expect(r.service).toBe('LIST');
    expect(T(r)).toEqual(['Nirvana/Lithium, "live":1', 'Tyler, The Creator/Earfquake:1']);
    expect(L(r)).toEqual([]);
    expect(T(await readImportFiles([f('Artista;Canción\nMarea;Saltos\n', 'l.csv')]))).toEqual(['Marea/Saltos:1']);
    // TuneMyMusic
    expect(T(await readImportFiles([f('Track name,Artist name,Album,Playlist name,Type,ISRC\nAlison,Slowdive,S,P,Playlist,X\n', 'My Spotify Library.csv')]))).toEqual(['Slowdive/Alison:1']);
  });
  it('.txt con "Artista - Canción" por línea (TuneMyMusic y nuestro Exportar)', async () => {
    const r = await readImportFiles([f('\uFEFFLa Paloma - Bravo Murillo\r\nError 97 - La hostia del siglo\r\nCarolina Durante - Aaaaaa#$!&\r\n\r\nError 97 - La hostia del siglo\r\n2. Biznaga – El Entusiasmo\r\nTyler, The Creator - Earfquake - Live\r\n', 'My_Spotify_Library.txt')]);
    expect(r.service).toBe('LIST');
    expect(T(r)).toEqual(['Error 97/La hostia del siglo:2', 'La Paloma/Bravo Murillo:1', 'Carolina Durante/Aaaaaa#$!&:1', 'Biznaga/El Entusiasmo:1', 'Tyler, The Creator/Earfquake - Live:1']);
    expect(A(r)[0]).toBe('Error 97:2');
    // Una biblioteca larga sale entera para elegir
    const many = await readImportFiles([f(Array.from({ length: 141 }, (_, i) => `Grupo ${i % 60} - Canción ${i}`).join('\n'), 'larga.txt')]);
    expect([many.artists.length, many.tracks.length]).toEqual([60, 141]);
    // Un texto que no es una lista de canciones sigue sin reconocerse
    await expect(readImportFiles([f('hola\nesto no es\nuna lista - de nada\n', 'notas.txt')])).rejects.toThrow('No reconocemos');
  });
  it('errores claros', async () => {
    const z = zip([['Spotify Account Data/YourLibrary.json', JSON.stringify({ tracks: [] })]]);
    await expect(readImportFiles([f('hola', 'x.zip')])).rejects.toThrow('dañado');
    await expect(readImportFiles([f(z.subarray(0, 60), 'x.zip')])).rejects.toThrow('dañado');
    await expect(readImportFiles([f(zip([['a/Payments.json', '{}']]), 'x.zip')])).rejects.toThrow('no hay datos de música');
    await expect(readImportFiles([f('{roto', 'YourLibrary.json')])).rejects.toThrow('No se puede leer YourLibrary.json');
    await expect(readImportFiles([f(z, 'x.zip')])).rejects.toThrow('no tienen canciones');
    await expect(readImportFiles([f('a,b\n1,2\n', 'x.csv')])).rejects.toThrow('No reconocemos');
    await expect(readImportFiles([f('x', 'foto.png')])).rejects.toThrow('No sabemos leer foto.png');
  });
  it('lo privado no se abre', () => {
    for (const p of ['Takeout/YouTube y YouTube Music/historial/historial de búsquedas.json', 'Takeout/YouTube and YouTube Music/history/search-history.html', 'x/Payments.json', 'x/SearchQueries.json', 'x/Identity.json', 'x/Apple ID account and device information.csv', 'Takeout/YouTube y YouTube Music/suscripciones/suscripciones.csv', 'Takeout/Mi actividad/Chrome/MiActividad.json'])
      expect(fileKind(p), p).toBeNull();
  });
  it('escuchas en tandas que caben en una petición', () => {
    const l = (n: number, name = 'x') => Array.from({ length: n }, () => ({ name, artistName: 'a', plays: 1 }));
    expect(listenBatches([])).toEqual([]);
    expect(listenBatches(l(1200)).map((b) => b.length)).toEqual([500, 500, 200]);
    const long = listenBatches(l(500, '東'.repeat(200)));
    expect(long.flat()).toHaveLength(500);
    expect(Math.max(...long.map((b) => Buffer.byteLength(JSON.stringify({ source: 'SPOTIFY', items: b }))))).toBeLessThan(100_000);
  });
  it('lista pegada', () => {
    expect(parseLines('1. Nirvana\n- Marea\n\n nirvana \n99 Posse')).toEqual(['Nirvana', 'Marea', '99 Posse']);
  });
  it('un archivo grande (15 MB) no se atasca', async () => {
    const big = 'Album Name,Song Name,Container Artist Name,Play Duration Milliseconds' + ',x'.repeat(60) + '\n' + Array.from({ length: 100000 }, (_, i) => `A,Canción ${i % 3000},Artista ${i % 500},60000${',v'.repeat(60)}`).join('\n');
    const r = await readImportFiles([f(zip([['Apple Music Play Activity.csv', big]]), 'b.zip')]);
    // Se ofrecen todos los artistas del archivo (aquí hay 500), no solo los primeros
    expect(r.artists).toHaveLength(500);
    expect(r.listens).toHaveLength(2000);
  }, 60000);
});
