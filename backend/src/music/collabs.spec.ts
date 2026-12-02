import { withoutCollabs } from './lastfm.service.js';

describe('withoutCollabs', () => {
  it('quita colaboraciones cuando el artista ya sale solo', () => {
    expect(withoutCollabs(['Extremoduro', 'Extremoduro, Albert Pla', 'Albert Pla & Extremoduro', 'Robe'])).toEqual([
      'Extremoduro',
      'Robe',
    ]);
  });

  it('quita siempre los "feat." y "ft."', () => {
    expect(withoutCollabs(['Bad Bunny feat. Drake', 'Rels B ft. Mala Rodríguez', 'Rosalía'])).toEqual(['Rosalía']);
  });

  it('respeta grupos con coma o "&" en el nombre', () => {
    const grupos = ['Black Country, New Road', 'Simon & Garfunkel', 'Earth, Wind & Fire', 'Lole Y Manuel'];
    expect(withoutCollabs(grupos)).toEqual(grupos);
  });

  it('tiene en cuenta el artista que se ha buscado', () => {
    expect(withoutCollabs(['Extremoduro, Albert Pla'], ['extremoduro'])).toEqual([]);
  });
});

describe('varios nombres completos seguidos', () => {
  it('se quitan, pero los grupos con comas se quedan', () => {
    const names = ['Harold Budd, Simon Raymonde, Robin Guthrie & Elizabeth Fraser', 'Crosby, Stills, Nash & Young', 'Earth, Wind & Fire', 'Fripp & Eno'];
    expect(withoutCollabs(names)).toEqual(names.slice(1));
  });
});
