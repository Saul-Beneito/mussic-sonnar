import { Test } from '@nestjs/testing';
import { BadRequestException, INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { newToken, sha256 } from './../src/auth/crypto.js';
import { MusicService } from './../src/music/music.service.js';
import { MailService } from './../src/mail/mail.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { SoundProvider } from './../src/sound/sound-provider.js';

// Recorrido completo de la Fase 2 contra la base de datos real (PostgreSQL en marcha y .env).
// No llama a Last.fm ni a ReccoBeats. Borra el usuario de prueba al terminar.
describe('Cuentas, gustos y favoritos (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const email = `e2e-${Date.now()}@example.com`;
  const password = 'clave-segura-1';

  beforeAll(async () => {
    // Los tests no envían emails de verdad aunque haya SMTP en el .env
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ configured: false, sendPasswordReset: async () => undefined })
      // Sin llamadas a Last.fm
      .overrideProvider(MusicService)
      .useValue({ userTracks: async () => [{ name: 'Lithium', artistName: 'Nirvana', plays: 30 }], artistBrief: async () => Promise.reject(new Error('sin red en los tests')), solo: async (n: string) => (n === 'Kase.O, Rozalén' ? 'Kase.O' : n) })
      // Perfiles de sonido de mentira
      .overrideProvider(SoundProvider)
      .useValue({ artistFeatures: async () => [0.2, 0.3, 0.4].map((energy) => ({ energy, valence: 0.2, danceability: 0.3, acousticness: 0.1, instrumentalness: 0.7, tempo: 110 })) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new StandardSchemaValidationPipe({ exceptionFactory: (issues) => new BadRequestException(issues[0]?.message) }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.artistSound.deleteMany({ where: { key: { startsWith: 'artistae2e' } } });
    await app.close();
  });

  const cookieFrom = (res: request.Response) => {
    const set = res.headers['set-cookie'] as unknown as string[];
    return set.find((c) => c.startsWith('ms_session='))!.split(';')[0];
  };

  it('registro → gustos y favoritos → cerrar sesión → volver a entrar → siguen ahí', async () => {
    const server = app.getHttpServer();

    const reg = await request(server).post('/auth/register').send({ name: 'E2E', email, password }).expect(201);
    expect(reg.headers['set-cookie']?.[0]).toMatch(/HttpOnly/);
    let cookie = cookieFrom(reg);

    await request(server).post('/auth/register').send({ email, password }).expect(409);

    await request(server).post('/me/tastes').set('Cookie', cookie).send({ kind: 'GENRE', name: 'Shoegaze' }).expect(201);
    await request(server)
      .post('/me/favorites')
      .set('Cookie', cookie)
      .send({ kind: 'TRACK', name: 'Creep', artistName: 'Radiohead' })
      .expect(201);
    // El mismo favorito escrito distinto no se duplica
    await request(server)
      .post('/me/favorites')
      .set('Cookie', cookie)
      .send({ kind: 'TRACK', name: 'creep ', artistName: 'RADIOHEAD' })
      .expect(201);

    await request(server).post('/auth/logout').set('Cookie', cookie).expect(204);
    await request(server).get('/me/favorites').set('Cookie', cookie).expect(401);

    await request(server).post('/auth/login').send({ email, password: 'otra-clave' }).expect(401);
    cookie = cookieFrom(await request(server).post('/auth/login').send({ email: email.toUpperCase(), password }).expect(200));

    const favs = await request(server).get('/me/favorites').set('Cookie', cookie).expect(200);
    expect(favs.body.items).toHaveLength(1);
    const tastes = await request(server).get('/me/tastes').set('Cookie', cookie).expect(200);
    expect(tastes.body.items[0]).toMatchObject({ kind: 'GENRE', name: 'shoegaze' });
  });

  it('sube el test de gustos hecho sin cuenta, sin duplicar lo que ya había', async () => {
    const server = app.getHttpServer();
    const cookie = cookieFrom(await request(server).post('/auth/login').send({ email, password }).expect(200));
    const res = await request(server)
      .post('/me/import')
      .set('Cookie', cookie)
      .send({
        tastes: [
          { kind: 'GENRE', name: 'shoegaze' }, // ya estaba guardado
          { kind: 'ARTIST', name: 'Slowdive' },
          { kind: 'TRACK', name: 'Alison', artistName: 'Slowdive' },
        ],
        preferences: { mode: 'descubrimiento', emerging: 60, energy: 'calma' },
      })
      .expect(201);
    expect(res.body.imported).toBe(2);
    const prefs = await request(server).get('/me/preferences').set('Cookie', cookie).expect(200);
    expect(prefs.body.preferences).toEqual({ mode: 'descubrimiento', emerging: 60, energy: 'calma' });
    await request(server).post('/me/import').send({ tastes: [] }).expect(401);
  });

  it('invitado: guarda gustos sin cuenta y al registrarse conserva todo', async () => {
    const server = app.getHttpServer();
    const guestEmail = `e2e-invitado-${Date.now()}@example.com`;
    const guest = await request(server).post('/auth/guest').expect(200);
    expect(guest.body.user).toMatchObject({ isGuest: true, email: null });
    const cookie = cookieFrom(guest);

    // Con sesión no crea otro invitado
    const again = await request(server).post('/auth/guest').set('Cookie', cookie).expect(200);
    expect(again.body.user.id).toBe(guest.body.user.id);

    await request(server).post('/me/tastes').set('Cookie', cookie).send({ kind: 'ARTIST', name: 'Slowdive' }).expect(201);
    // Un invitado no tiene contraseña que cambiar
    await request(server).post('/auth/password').set('Cookie', cookie).send({ currentPassword: 'x', newPassword: 'clave-nueva-9' }).expect(403);

    const reg = await request(server).post('/auth/register').set('Cookie', cookie).send({ email: guestEmail, password }).expect(201);
    expect(reg.body.user).toMatchObject({ id: guest.body.user.id, isGuest: false, email: guestEmail });
    const tastes = await request(server).get('/me/tastes').set('Cookie', cookie).expect(200);
    expect(tastes.body.items.map((t: { name: string }) => t.name)).toEqual(['Slowdive']);
    await prisma.user.deleteMany({ where: { email: guestEmail } });
  });

  it('invitado que inicia sesión: lo guardado se pasa a su cuenta y el invitado desaparece', async () => {
    const server = app.getHttpServer();
    const guest = await request(server).post('/auth/guest').expect(200);
    const guestCookie = cookieFrom(guest);
    await request(server).post('/me/favorites').set('Cookie', guestCookie).send({ kind: 'ARTIST', name: 'Lush' }).expect(201);

    const login = await request(server).post('/auth/login').set('Cookie', guestCookie).send({ email, password }).expect(200);
    const cookie = cookieFrom(login);
    const favs = await request(server).get('/me/favorites').set('Cookie', cookie).expect(200);
    expect(favs.body.items.map((f: { name: string }) => f.name)).toContain('Lush');
    expect(await prisma.user.findUnique({ where: { id: guest.body.user.id } })).toBeNull();
  });

  it('no me gusta: se guarda, quita el me gusta del mismo elemento y al revés', async () => {
    const server = app.getHttpServer();
    const cookie = cookieFrom(await request(server).post('/auth/login').send({ email, password }).expect(200));
    const track = { kind: 'TRACK', name: 'Creep', artistName: 'Radiohead' };

    // Creep está en favoritos (primer test): al darle "no me gusta" deja de estarlo
    const dis = await request(server).post('/me/dislikes').set('Cookie', cookie).send(track).expect(201);
    let favs = await request(server).get('/me/favorites').set('Cookie', cookie).expect(200);
    expect(favs.body.items.some((f: { name: string }) => f.name === 'Creep')).toBe(false);
    const list = await request(server).get('/me/dislikes').set('Cookie', cookie).expect(200);
    expect(list.body.items[0]).toMatchObject({ id: dis.body.item.id, kind: 'TRACK', name: 'Creep' });

    // Volver a darle me gusta quita el "no me gusta"
    await request(server).post('/me/favorites').set('Cookie', cookie).send(track).expect(201);
    expect((await request(server).get('/me/dislikes').set('Cookie', cookie).expect(200)).body.items).toHaveLength(0);
    favs = await request(server).get('/me/favorites').set('Cookie', cookie).expect(200);
    expect(favs.body.items.some((f: { name: string }) => f.name === 'Creep')).toBe(true);

    // Y se puede quitar
    const again = await request(server).post('/me/dislikes').set('Cookie', cookie).send({ kind: 'ARTIST', name: 'Coldplay' }).expect(201);
    await request(server).delete(`/me/dislikes/${again.body.item.id}`).set('Cookie', cookie).expect(204);
    await request(server).get('/me/dislikes').expect(401);
  });

  it('perfil de sonido: vacío sin artistas y calculado con ellos', async () => {
    const server = app.getHttpServer();
    await request(server).get('/me/sound').expect(401);
    const guest = await request(server).post('/auth/guest').expect(200);
    const cookie = cookieFrom(guest);
    const empty = await request(server).get('/me/sound').set('Cookie', cookie).expect(200);
    expect(empty.body).toMatchObject({ profile: null, total: 0 });

    const name = `Artista E2E ${Date.now()}`;
    await request(server).post('/me/tastes').set('Cookie', cookie).send({ kind: 'ARTIST', name }).expect(201);
    const full = await request(server).get('/me/sound').set('Cookie', cookie).expect(200);
    expect(full.body).toMatchObject({ artists: 1, total: 1, description: 'tranquilo, melancólico e instrumental' });
    expect(full.body.profile).toMatchObject({ energy: 0.3, tracks: 3 });
    const artist = await request(server).get('/music/artist-sound').query({ name }).expect(200);
    expect(artist.body.sound.energy).toBe(0.3);
    await prisma.user.delete({ where: { id: guest.body.user.id } });
  });

  it('una colaboración se guarda a nombre del artista principal, y no se duplica', async () => {
    const server = app.getHttpServer();
    const guest = await request(server).post('/auth/guest').expect(200);
    const cookie = cookieFrom(guest);
    const song = { kind: 'TRACK', name: 'Mazas y Catapultas', artistName: 'Kase.O, Rozalén' };
    for (const path of ['tastes', 'favorites']) {
      const { body } = await request(server).post(`/me/${path}`).set('Cookie', cookie).send(song).expect(201);
      expect(body.item.artistName).toBe('Kase.O');
      await request(server).post(`/me/${path}`).set('Cookie', cookie).send({ ...song, artistName: 'Kase.O' }).expect(201);
      expect((await request(server).get(`/me/${path}`).set('Cookie', cookie).expect(200)).body.items).toHaveLength(1);
    }
    await request(server).post('/me/import').set('Cookie', cookie).send({ tastes: [{ kind: 'ARTIST', name: 'Kase.O, Rozalén' }, { kind: 'ARTIST', name: 'Kase.O' }] }).expect(201);
    const artists = (await request(server).get('/me/tastes').set('Cookie', cookie).expect(200)).body.items.filter((t: { kind: string }) => t.kind === 'ARTIST');
    expect(artists.map((t: { name: string }) => t.name)).toEqual(['Kase.O']);
    await prisma.user.delete({ where: { id: guest.body.user.id } });
  });

  it('importar: guarda el origen, no duplica y se puede quitar de una vez', async () => {
    const server = app.getHttpServer();
    const guest = await request(server).post('/auth/guest').expect(200);
    const cookie = cookieFrom(guest);
    await request(server).post('/me/tastes').set('Cookie', cookie).send({ kind: 'ARTIST', name: 'Nirvana' }).expect(201);
    const tastes = [
      { kind: 'ARTIST', name: 'nirvana' }, // ya estaba, elegido a mano
      { kind: 'ARTIST', name: 'Extremoduro' },
      { kind: 'ARTIST', name: 'Marea' },
      { kind: 'TRACK', name: 'Salir', artistName: 'Extremoduro' },
    ];
    const res = await request(server).post('/me/import').set('Cookie', cookie).send({ tastes, source: 'SPOTIFY' }).expect(201);
    expect(res.body.imported).toBe(3);
    const list = (await request(server).get('/me/tastes').set('Cookie', cookie).expect(200)).body.items as { name: string; source: string }[];
    expect(list.find((t) => t.name === 'Nirvana')?.source).toBe('MANUAL');
    expect(list.filter((t) => t.source === 'SPOTIFY')).toHaveLength(3);
    // El primero de la lista (lo más escuchado) queda como el más reciente
    const imported = list.filter((t) => t.source === 'SPOTIFY').map((t) => t.name);
    expect(imported.indexOf('Extremoduro')).toBeGreaterThan(imported.indexOf('Marea'));

    await request(server).delete('/me/tastes').query({ source: 'MANUAL' }).set('Cookie', cookie).expect(400);
    const del = await request(server).delete('/me/tastes').query({ source: 'SPOTIFY' }).set('Cookie', cookie).expect(200);
    expect(del.body.removed).toBe(3);
    const left = (await request(server).get('/me/tastes').set('Cookie', cookie).expect(200)).body.items as { name: string }[];
    expect(left.map((t) => t.name)).toEqual(['Nirvana']);
    const all = await request(server).delete('/me/tastes/all').set('Cookie', cookie).expect(200);
    expect(all.body.removed).toBe(1);
    expect((await request(server).get('/me/tastes').set('Cookie', cookie).expect(200)).body.items).toEqual([]);

    const bad = await request(server).post('/me/import/lastfm').set('Cookie', cookie).send({ user: 'https://last.fm/user/x' }).expect(400);
    expect(bad.body.message).toContain('no es válido');
    await request(server).post('/me/import/resolve').send({ lines: ['x'] }).expect(401);
    await prisma.user.delete({ where: { id: guest.body.user.id } });
  });

  it('escuchas: guardar sin sumar dos veces, ver solo las propias, pasar a la cuenta y borrar', async () => {
    const server = app.getHttpServer();
    const guest = await request(server).post('/auth/guest').expect(200);
    let cookie = cookieFrom(guest);
    const save = (source: string, items: unknown) => request(server).post('/me/listens').set('Cookie', cookie).send({ source, items });
    const get = async () => (await request(server).get('/me/listens').set('Cookie', cookie).expect(200)).body;
    expect(await get()).toMatchObject({ plays: 0, songs: 0 });

    await save('SPOTIFY', [{ name: 'Salir', artistName: 'Extremoduro', plays: 12 }, { name: 'Lithium', artistName: 'Nirvana', plays: 5 }]).expect(200);
    // Otra vez lo mismo (menos completo) no suma ni baja; escrito distinto, es la misma canción
    await save('SPOTIFY', [{ name: 'salir ', artistName: 'EXTREMODURO', plays: 3 }, { name: 'Lithium', artistName: 'Nirvana', plays: 8 }]).expect(200);
    await request(server).post('/me/listens/lastfm').set('Cookie', cookie).send({ user: 'alguien' }).expect(200);
    const data = await get();
    expect(data).toMatchObject({ plays: 42, songs: 2 });
    expect(data.tracks).toEqual([{ name: 'Lithium', artistName: 'Nirvana', plays: 30 }, { name: 'Salir', artistName: 'Extremoduro', plays: 12 }]);

    await save('MANUAL', [{ name: 'x', artistName: 'y', plays: 1 }]).expect(400);
    await save('SPOTIFY', [{ name: 'x', artistName: 'y', plays: 0 }]).expect(400);
    await save('SPOTIFY', [{ name: 'x' + String.fromCharCode(0), artistName: 'y', plays: 1 }]).expect(400);
    await request(server).get('/me/listens').expect(401);
    const other = await request(server).post('/auth/guest').expect(200);
    expect((await request(server).get('/me/listens').set('Cookie', cookieFrom(other)).expect(200)).body.songs).toBe(0);
    await prisma.user.delete({ where: { id: other.body.user.id } });

    // Al entrar en su cuenta, lo del invitado pasa a ella
    // (directo al servicio: la ruta admite pocos inicios de sesión por minuto)
    const { token } = await app.get(AuthService).login(email, password, guest.body.user);
    cookie = `ms_session=${token}`;
    expect((await get()).songs).toBe(2);
    expect(await prisma.listen.count({ where: { userId: guest.body.user.id } })).toBe(0);

    // Quitar lo importado de un sitio quita también sus escuchas
    await request(server).delete('/me/tastes').query({ source: 'LASTFM' }).set('Cookie', cookie).expect(200);
    expect((await get()).sources.map((x: { source: string }) => x.source)).toEqual(['SPOTIFY']);
    expect((await request(server).delete('/me/listens').set('Cookie', cookie).expect(200)).body.removed).toBe(2);
    expect((await get()).songs).toBe(0);
  });

  it('me gusta de Explorar: entra en gustos y favoritos, quita el no me gusta y se deshace entero', async () => {
    const server = app.getHttpServer();
    const guest = await request(server).post('/auth/guest').expect(200);
    const cookie = cookieFrom(guest);
    const items = async (list: string) => (await request(server).get(`/me/${list}`).set('Cookie', cookie).expect(200)).body.items as { id: string; name: string }[];
    const song = { kind: 'TRACK', name: 'Alison', artistName: 'Slowdive' };
    await request(server).post('/me/dislikes').set('Cookie', cookie).send(song).expect(201);

    const like = await request(server).post('/me/likes').set('Cookie', cookie).send(song).expect(201);
    const again = await request(server).post('/me/likes').set('Cookie', cookie).send({ ...song, name: 'alison ' }).expect(201);
    expect(again.body.item.id).toBe(like.body.item.id);
    expect((await items('tastes')).map((t) => t.id)).toEqual([like.body.item.id]);
    expect(await items('favorites')).toHaveLength(1);
    expect(await items('dislikes')).toHaveLength(0);
    // Una colaboración se guarda a nombre del artista principal
    await request(server).post('/me/likes').set('Cookie', cookie).send({ kind: 'ARTIST', name: 'Kase.O, Rozalén' }).expect(201);
    expect((await items('tastes')).map((t) => t.name)).toContain('Kase.O');

    await request(server).post('/me/likes').set('Cookie', cookie).send({ kind: 'TRACK', name: 'Alison' }).expect(400);
    await request(server).post('/me/likes').set('Cookie', cookie).send({ kind: 'GENRE', name: 'rock' }).expect(400);
    await request(server).post('/me/likes').send(song).expect(401);
    // Nadie quita los me gusta de otro
    const other = await request(server).post('/auth/guest').expect(200);
    await request(server).delete(`/me/likes/${like.body.item.id}`).set('Cookie', cookieFrom(other)).expect(404);

    await request(server).delete(`/me/likes/${like.body.item.id}`).set('Cookie', cookie).expect(204);
    expect((await items('tastes')).map((t) => t.name)).toEqual(['Kase.O']);
    expect((await items('favorites')).map((t) => t.name)).toEqual(['Kase.O']);
    await prisma.user.deleteMany({ where: { id: { in: [guest.body.user.id, other.body.user.id] } } });
  });

  it('playlists: crear, añadir sin repetir, ordenar, quitar, y solo las propias', async () => {
    const server = app.getHttpServer();
    const guest = await request(server).post('/auth/guest').expect(200);
    const cookie = cookieFrom(guest);
    const song = (name: string, artist = 'Nirvana') => ({ name, artist });
    await request(server).post('/me/playlists').send({ name: 'x' }).expect(401);
    await request(server).post('/me/playlists').set('Cookie', cookie).send({ name: '  ' }).expect(400);

    const p = (await request(server).post('/me/playlists').set('Cookie', cookie).send({ name: 'Mía', songs: [song('Lithium'), song('Polly')] }).expect(201)).body;
    expect(p.items.map((i: { name: string }) => i.name)).toEqual(['Lithium', 'Polly']);
    const add = await request(server).post(`/me/playlists/${p.id}/items`).set('Cookie', cookie).send({ songs: [song('LITHIUM (Live)'), song('Alison', 'Slowdive')] }).expect(201);
    expect(add.body.added).toBe(1);
    let full = (await request(server).get(`/me/playlists/${p.id}`).set('Cookie', cookie).expect(200)).body;
    const ids = full.items.map((i: { id: string }) => i.id);
    await request(server).put(`/me/playlists/${p.id}/order`).set('Cookie', cookie).send({ ids: [ids[2], ids[0]] }).expect(400);
    await request(server).put(`/me/playlists/${p.id}/order`).set('Cookie', cookie).send({ ids: [ids[2], ids[0], ids[1]] }).expect(204);
    await request(server).delete(`/me/playlists/${p.id}/items/${ids[0]}`).set('Cookie', cookie).expect(204);
    await request(server).patch(`/me/playlists/${p.id}`).set('Cookie', cookie).send({ name: 'Otra' }).expect(204);
    full = (await request(server).get(`/me/playlists/${p.id}`).set('Cookie', cookie).expect(200)).body;
    expect(full).toMatchObject({ name: 'Otra' });
    expect(full.items.map((i: { name: string }) => i.name)).toEqual(['Alison', 'Polly']);

    // Otro usuario no la ve ni la toca
    const other = cookieFrom(await request(server).post('/auth/login').send({ email, password }).expect(200));
    await request(server).get(`/me/playlists/${p.id}`).set('Cookie', other).expect(404);
    await request(server).delete(`/me/playlists/${p.id}`).set('Cookie', other).expect(404);
    await request(server).post(`/me/playlists/${p.id}/items`).set('Cookie', other).send({ songs: [song('x')] }).expect(404);

    // Al iniciar sesión siendo invitado, pasa a la cuenta
    const merged = cookieFrom(await request(server).post('/auth/login').set('Cookie', cookie).send({ email, password }).expect(200));
    const list = (await request(server).get('/me/playlists').set('Cookie', merged).expect(200)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Otra', count: 2, artists: ['Slowdive', 'Nirvana'] });
    await request(server).delete(`/me/playlists/${p.id}`).set('Cookie', merged).expect(204);
  });

  it('estadísticas y ajuste de aprender de los me gusta', async () => {
    const server = app.getHttpServer();
    const guest = await request(server).post('/auth/guest').expect(200);
    const cookie = cookieFrom(guest);
    const stats = (await request(server).get('/me/stats').set('Cookie', cookie).expect(200)).body;
    expect(stats).toMatchObject({ recommended: 0, discoveredTotal: 0, emergingShare: null, genres: [], learning: { active: false, enabled: true } });
    await request(server).patch('/me/settings').set('Cookie', cookie).send({ learnFromLikes: false }).expect(200);
    expect((await request(server).get('/me/settings').set('Cookie', cookie).expect(200)).body).toEqual({ learnFromLikes: false, languages: [] });

    // Idiomas: varios, sin repetir; uno que no existe se rechaza
    await request(server).patch('/me/settings').set('Cookie', cookie).send({ languages: ['es', 'ca', 'es'] }).expect(200);
    expect((await request(server).get('/me/settings').set('Cookie', cookie).expect(200)).body).toEqual({ learnFromLikes: false, languages: ['es', 'ca'] });
    await request(server).patch('/me/settings').set('Cookie', cookie).send({ languages: ['klingon'] }).expect(400);
    await request(server).patch('/me/settings').set('Cookie', cookie).send({ languages: [] }).expect(200);

    // Un artista recomendado al que después se le da me gusta es un descubrimiento
    await prisma.shownRecommendation.create({ data: { userId: guest.body.user.id, artistKey: 'artistae2edescubierto', modes: ['fuera'], listeners: 5000 } });
    await request(server).post('/me/favorites').set('Cookie', cookie).send({ kind: 'TRACK', name: 'x', artistName: 'Artista E2E Descubierto' }).expect(201);
    const after = (await request(server).get('/me/stats').set('Cookie', cookie).expect(200)).body;
    expect(after.discovered).toEqual([{ name: 'Artista E2E Descubierto', emerging: true }]);
    expect(after.modes.find((m: { mode: string }) => m.mode === 'fuera')).toMatchObject({ likes: 1, dislikes: 0 });
    await prisma.user.delete({ where: { id: guest.body.user.id } });
  });

  it('valida los datos con mensajes legibles', async () => {
    const res = await request(app.getHttpServer()).post('/auth/register').send({ email: 'x@example.com', password: '123' }).expect(400);
    expect(res.body.message).toBe('La contraseña debe tener al menos 8 caracteres');
  });

  it('restablecer contraseña: el enlace sirve una sola vez y cierra las sesiones', async () => {
    const server = app.getHttpServer();
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const oldCookie = cookieFrom(await request(server).post('/auth/login').send({ email, password }).expect(200));

    // Pedir el enlace responde igual exista o no el email
    await request(server).post('/auth/forgot').send({ email }).expect(204);
    await request(server).post('/auth/forgot').send({ email: 'nadie@example.com' }).expect(204);

    // El token real solo va por email; aquí se crea uno conocido directamente en la base de datos
    const token = newToken();
    await prisma.passwordReset.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60_000) },
    });
    await request(server).post('/auth/reset').send({ token, password: 'clave-nueva-2' }).expect(204);
    await request(server).post('/auth/reset').send({ token, password: 'clave-nueva-3' }).expect(401);

    await request(server).get('/auth/me').set('Cookie', oldCookie).expect(401);
    await request(server).post('/auth/login').send({ email, password }).expect(401);
    await request(server).post('/auth/login').send({ email, password: 'clave-nueva-2' }).expect(200);
  });
});
