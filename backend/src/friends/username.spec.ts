import { isValidUsername, normalizeUsername } from './username.js';

describe('Nombre de usuario', () => {
  it('quita la arroba, los espacios y las mayúsculas', () => {
    expect(normalizeUsername('  @@Saul.B ')).toBe('saul.b');
  });

  it.each(['saul', 'saul_b', 'dj.marea', 'a12', '9lives', 'x'.repeat(20)])('acepta %s', (u) => {
    expect(isValidUsername(u)).toBe(true);
  });

  it.each(['ab', 'x'.repeat(21), '_saul', '.saul', 'saúl', 'saul b', 'saul-b', 'saul@mail', ''])('rechaza "%s"', (u) => {
    expect(isValidUsername(u)).toBe(false);
  });
});
