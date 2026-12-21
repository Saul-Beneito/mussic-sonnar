import { Test } from '@nestjs/testing';
import { BadRequestException, INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { itemKey } from './../src/me/item-key.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Amigos contra la base de datos real: dos cuentas se buscan, se piden amistad y ven sus gustos.
// Borra las cuentas de prueba al terminar.
describe('Amigos (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const stamp = Date.now().toString(36);
  const emails = [`e2e-ana-${stamp}@example.com`, `e2e-bea-${stamp}@example.com`];
  const ana = `ana_${stamp}`;
  const bea = `bea_${stamp}`;
  let anaCookie = '';
  let beaCookie = '';
  let guestCookie = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: (issues) => new BadRequestException(issues[0]?.message) }));
    await app.init();
    prisma = app.get(PrismaService);
    // Las cuentas se crean sin pasar por la ruta de registro, que tiene un límite por minuto
    const auth = app.get(AuthService);
    const a = await auth.register(emails[0], 'clave-segura-1', 'Ana Prueba', null);
    const b = await auth.register(emails[1], 'clave-segura-1', 'Bea Prueba', null);
    const g = await auth.createGuest();
    anaCookie = `ms_session=${a.token}`;
    beaCookie = `ms_session=${b.token}`;
    guestCookie = `ms_session=${g.token}`;
    guestId = g.user.id;
    // Gustos y favoritos de cada una: tienen a Nirvana en común
    const taste = <K extends string>(userId: string, kind: K, name: string, artistName: string | null = null) => ({ userId, kind, name, artistName, key: itemKey(name, artistName) });
    await prisma.taste.createMany({
      data: [taste(a.user.id, 'ARTIST' as const, 'Nirvana'), taste(a.user.id, 'GENRE' as const, 'grunge'), taste(b.user.id, 'ARTIST' as const, 'Marea'), taste(b.user.id, 'TRACK' as const, 'Lithium', 'Nirvana')],
    });
    await prisma.favorite.createMany({ data: [taste(a.user.id, 'TRACK' as const, 'Lithium', 'Nirvana'), taste(b.user.id, 'ARTIST' as const, 'Nirvana')] });
  });
  let guestId = '';

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { OR: [{ email: { in: emails } }, { id: guestId }] } });
    await app.close();
  });

  it('nombre de usuario, búsqueda, solicitud, gustos del amigo y dejar de ser amigos', async () => {
    const server = app.getHttpServer();

    // Sin nombre de usuario no se puede pedir amistad
    await request(server).post('/me/friends/requests').set('Cookie', anaCookie).send({ username: bea }).expect(400);

    await request(server).put('/me/friends/username').set('Cookie', anaCookie).send({ username: `@${ana.toUpperCase()}` }).expect(200, { username: ana });
    await request(server).put('/me/friends/username').set('Cookie', beaCookie).send({ username: 'no vale' }).expect(400);
    await request(server).put('/me/friends/username').set('Cookie', beaCookie).send({ username: ana }).expect(409);
    await request(server).put('/me/friends/username').set('Cookie', beaCookie).send({ username: bea }).expect(200);

    // Se encuentra por nombre de usuario y por nombre, nunca por email
    const byUser = await request(server).get('/me/friends/search').query({ q: bea }).set('Cookie', anaCookie).expect(200);
    expect(byUser.body.items).toEqual([{ username: bea, name: 'Bea Prueba', avatar: null, relation: 'ninguna' }]);
    const byName = await request(server).get('/me/friends/search').query({ q: 'bea prue' }).set('Cookie', anaCookie).expect(200);
    expect(byName.body.items.map((i: { username: string }) => i.username)).toContain(bea);
    const byEmail = await request(server).get('/me/friends/search').query({ q: emails[1] }).set('Cookie', anaCookie).expect(200);
    expect(byEmail.body.items).toEqual([]);

    // Antes de aceptar no se ve nada
    await request(server).post('/me/friends/requests').set('Cookie', anaCookie).send({ username: bea }).expect(201, { relation: 'enviada' });
    await request(server).get(`/me/friends/${bea}`).set('Cookie', anaCookie).expect(404);
    const pending = await request(server).get('/me/friends').set('Cookie', beaCookie).expect(200);
    expect(pending.body.incoming.map((f: { username: string }) => f.username)).toEqual([ana]);
    expect(pending.body.friends).toEqual([]);

    await request(server).post(`/me/friends/requests/${ana}/accept`).set('Cookie', beaCookie).expect(204);
    const list = await request(server).get('/me/friends').set('Cookie', anaCookie).expect(200);
    expect(list.body.friends.map((f: { username: string }) => f.username)).toEqual([bea]);
    expect(list.body.outgoing).toEqual([]);

    // Ana ve los gustos y los me gusta de Bea, con lo que tienen en común marcado
    const profile = await request(server).get(`/me/friends/${bea}`).set('Cookie', anaCookie).expect(200);
    expect(profile.body.user).toMatchObject({ username: bea, name: 'Bea Prueba' });
    expect(profile.body.commonArtists).toEqual(['Nirvana']);
    expect(profile.body.tastes).toEqual(
      expect.arrayContaining([
        { kind: 'ARTIST', name: 'Marea', artistName: null, common: false, favoriteId: null },
        expect.objectContaining({ kind: 'TRACK', name: 'Lithium', artistName: 'Nirvana', common: true, favoriteId: expect.any(String) }),
      ]),
    );
    expect(profile.body.favorites).toEqual([{ kind: 'ARTIST', name: 'Nirvana', artistName: null, common: true, favoriteId: null }]);

    // Los invitados no tienen amigos
    await request(server).get('/me/friends').set('Cookie', guestCookie).expect(403);
    await request(server).get('/me/friends/search').query({ q: bea }).set('Cookie', guestCookie).expect(403);

    // Dejar de ser amigos: ya no se ven
    await request(server).delete(`/me/friends/${ana}`).set('Cookie', beaCookie).expect(204);
    await request(server).get(`/me/friends/${bea}`).set('Cookie', anaCookie).expect(404);

    // Si las dos se piden amistad, quedan como amigas sin tener que aceptar
    await request(server).post('/me/friends/requests').set('Cookie', beaCookie).send({ username: ana }).expect(201, { relation: 'enviada' });
    await request(server).post('/me/friends/requests').set('Cookie', anaCookie).send({ username: bea }).expect(201, { relation: 'amigos' });
    await request(server).post('/me/friends/requests').set('Cookie', anaCookie).send({ username: ana }).expect(400);
    await request(server).post('/me/friends/requests').set('Cookie', anaCookie).send({ username: 'nadie_se_llama_asi' }).expect(404);
  });
});
