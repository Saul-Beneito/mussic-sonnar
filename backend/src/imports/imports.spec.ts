import { BadGatewayException, NotFoundException } from '@nestjs/common';
import type { LastfmService } from '../lastfm/lastfm.service.js';
import { ImportsService, splitLine } from './imports.service.js';
import { pickSeeds } from '../recommendations/seeds.js';

describe('splitLine', () => {
  it('separa artista y canción, sin romper nombres con guion', () => {
    expect(splitLine('Nirvana - Lithium')).toEqual(['Nirvana', 'Lithium']);
    expect(splitLine('Nirvana – Lithium')).toEqual(['Nirvana', 'Lithium']);
    expect(splitLine('M-Clan')).toBeNull();
    expect(splitLine('Jay-Z - 99 Problems')).toEqual(['Jay-Z', '99 Problems']);
  });
});

describe('ImportsService', () => {
  // También existe la canción "Nirvana" de un grupo "Lithium", pero nadie la escucha
  const tracks: Record<string, { name: string; artist: string; listeners: number }> = {
    'nirvana|lithium': { name: 'Lithium', artist: 'Nirvana', listeners: 1000 },
    'lithium|nirvana': { name: 'Nirvana', artist: 'Lithium', listeners: 4 },
  };
  const artists = ['Nirvana', 'M-Clan', 'Simon - Garfunkel'];
  const lastfm = {
    trackInfo: async (artist: string, name: string) => {
      const t = tracks[`${artist}|${name}`.toLowerCase()];
      if (!t) throw new NotFoundException();
      return t;
    },
    findArtist: async (name: string) => (name === 'rosalia' ? { name: 'ROSALÍA', listeners: 2_000_000 } : null),
    artistBrief: async (name: string) => {
      const a = artists.find((x) => x.toLowerCase() === name.toLowerCase());
      if (!a) throw new NotFoundException();
      return { name: a, listeners: 5, tags: [] };
    },
  } as unknown as LastfmService;

  it('reconoce artistas y canciones en cualquier orden, sin repetir, y dice qué no ha encontrado', async () => {
    const r = await new ImportsService(lastfm).resolve(['nirvana', 'Nirvana - Lithium', 'Lithium - Nirvana', 'm-clan', 'Simon - Garfunkel', 'rosalia', 'zzz']);
    expect(r.found.map((f) => `${f.kind} ${f.name}`)).toEqual(['ARTIST Nirvana', 'TRACK Lithium', 'ARTIST M-Clan', 'ARTIST Simon - Garfunkel', 'ARTIST ROSALÍA']);
    expect(r.missing).toEqual(['zzz']);
  });

  it('si el servicio no responde, avisa en vez de decir que no existe', async () => {
    const down = { findArtist: async () => Promise.reject(new BadGatewayException('no responde')), artistBrief: async () => Promise.reject(new BadGatewayException('no responde')) } as unknown as LastfmService;
    await expect(new ImportsService(down).resolve(['Nirvana'])).rejects.toThrow('no responde');
  });
});

describe('pickSeeds', () => {
  const taste = (name: string, source: string) => ({ name, source });
  it('reparte entre lo elegido a mano y lo importado', () => {
    const manual = ['a1', 'a2'].map((n) => taste(n, 'MANUAL'));
    const spotify = ['s1', 's2', 's3', 's4'].map((n) => taste(n, 'SPOTIFY'));
    expect(pickSeeds([...spotify, ...manual], [], 4)).toEqual(['s1', 'a1', 's2', 'a2']);
  });
  it('no repite y reserva sitio para dos me gusta', () => {
    const many = Array.from({ length: 20 }, (_, i) => taste(`s${i}`, 'SPOTIFY'));
    const out = pickSeeds([...many, taste('S0', 'MANUAL')], ['l1', 'l2', 'l3', 'l4'], 10);
    expect(out).toHaveLength(10);
    expect(out.slice(-2)).toEqual(['l1', 'l2']);
    expect(new Set(out.map((n) => n.toLowerCase())).size).toBe(10);
  });
  it('con pocos gustos caben tres me gusta', () => {
    expect(pickSeeds([taste('a', 'MANUAL')], ['l1', 'l2', 'l3', 'l4', 'A'], 10)).toEqual(['a', 'l1', 'l2', 'l3']);
  });
});
