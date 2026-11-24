import { pickVerified } from './genres.service.js';

describe('pickVerified', () => {
  it('solo artistas comprobados y con un máximo por artista', () => {
    const items = [
      { artist: 'Darkthrone', name: 'a' },
      { artist: 'Justin Bieber', name: 'b' },
      { artist: 'darkthrone', name: 'c' },
      { artist: 'Mayhem', name: 'd' },
    ];
    expect(pickVerified(items, new Set(['darkthrone', 'mayhem']), 10, 1).map((x) => x.name)).toEqual(['a', 'd']);
  });
});
