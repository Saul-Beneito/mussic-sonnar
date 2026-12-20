import { BadGatewayException, NotFoundException } from '@nestjs/common';
import type { MusicService } from '../music/music.service.js';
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
  } as unknown as MusicService;

  it('reconoce artistas y canciones en cualquier orden, sin repetir, y dice qué no ha encontrado', async () => {
    const r = await new ImportsService(lastfm).resolve(['nirvana', 'Nirvana - Lithium', 'Lithium - Nirvana', 'm-clan', 'Simon - Garfunkel', 'rosalia', 'zzz']);
    expect(r.found.map((f) => `${f.kind} ${f.name}`)).toEqual(['ARTIST Nirvana', 'TRACK Lithium', 'ARTIST M-Clan', 'ARTIST Simon - Garfunkel', 'ARTIST ROSALÍA']);
    expect(r.missing).toEqual(['zzz']);
  });

  it('si el servicio no responde, avisa en vez de decir que no existe', async () => {
    const down = { findArtist: async () => Promise.reject(new BadGatewayException('no responde')), artistBrief: async () => Promise.reject(new BadGatewayException('no responde')) } as unknown as MusicService;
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
  it('géneros de una lista: los que comparten más artistas, sin etiquetas que no son estilos', async () => {
    const tags: Record<string, string[]> = {
      'La Paloma': ['indie', 'spanish', 'indie rock', 'pop'],
      'Carolina Durante': ['Indie Rock', 'punk', 'seen live', 'indie'],
      'Error 97': ['punk', 'indie rock'],
      Raro: ['a', '2000s', 'seen live', 'all', 'x', 'shoegaze'],
    };
    const music = {
      artistBrief: async (name: string) => {
        if (!tags[name]) throw new BadGatewayException();
        return { name, listeners: 1, tags: tags[name] };
      },
    } as unknown as MusicService;
    const r = await new ImportsService(music).genres([
      { name: 'La Paloma', count: 22 },
      { name: 'Carolina Durante', count: 18 },
      { name: 'Error 97', count: 14 },
      { name: 'Raro', count: 1 },
      { name: 'Falla', count: 1 },
    ]);
    expect(r.map((g) => `${g.name}:${g.count}`)).toEqual(['indie rock:3', 'indie:2', 'punk:2', 'pop:1']);
    expect(r.every((g) => g.kind === 'GENRE')).toBe(true);
  });
});
