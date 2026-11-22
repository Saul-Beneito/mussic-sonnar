import { pickDistinct } from './more-like.js';
import { trackKey } from './scoring.js';

describe('más como esto', () => {
  const similar = [
    { name: 'Machine Gun', artist: 'Slowdive', match: 1 },
    { name: 'When You Sleep', artist: 'my bloody valentine', match: 0.4 },
    { name: 'Sometimes', artist: 'my bloody valentine', match: 0.38 },
    { name: 'Starting Over', artist: 'LSD and the Search for God', match: 0.36 },
    { name: 'Sweetness and Light', artist: 'Lush', match: 0.3 },
    { name: 'Vapour Trail', artist: 'Ride', match: 0.2 },
  ];

  it('da 3 canciones de artistas distintos y no del artista que te gusta', () => {
    expect(pickDistinct('Slowdive', similar)).toEqual([
      { name: 'When You Sleep', artist: 'my bloody valentine' },
      { name: 'Starting Over', artist: 'LSD and the Search for God' },
      { name: 'Sweetness and Light', artist: 'Lush' },
    ]);
  });

  it('salta las que ya tienes', () => {
    const out = pickDistinct('Slowdive', similar, new Set([trackKey('my bloody valentine', 'When You Sleep')]));
    expect(out[0]).toEqual({ name: 'Sometimes', artist: 'my bloody valentine' });
  });
});
