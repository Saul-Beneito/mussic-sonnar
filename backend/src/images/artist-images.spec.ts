import { normalizeName, pickPicture } from './artist-images.service.js';

describe('fotos de artistas', () => {
  it('compara nombres sin tildes, mayúsculas ni signos', () => {
    expect(normalizeName('Lole Y Manuel')).toBe(normalizeName('Lole y Manuel'));
    expect(normalizeName('Sílvia Pérez Cruz')).toBe('silviaperezcruz');
    expect(normalizeName('Simon & Garfunkel')).toBe(normalizeName('Simon and Garfunkel'));
  });

  it('solo acepta la foto del mismo artista y descarta las vacías', () => {
    const results = [
      { name: 'Slow Dive.', picture_big: 'https://x/artist/aaa/500', nb_fan: 24 },
      { name: 'Slowdive', picture_big: 'https://x/artist/bbb/500', nb_fan: 84608 },
    ];
    expect(pickPicture('slowdive', results)).toBe('https://x/artist/bbb/500');
    expect(pickPicture('Slow Mike', results)).toBeNull();
    expect(pickPicture('Nadie', [{ name: 'Nadie', picture_big: 'https://x/images/artist//500x500.jpg' }])).toBeNull();
  });
});
