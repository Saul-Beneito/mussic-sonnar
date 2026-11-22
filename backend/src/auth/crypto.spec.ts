import { DUMMY_HASH, hashPassword, newToken, sha256, verifyPassword } from './crypto.js';
import { itemKey } from '../me/me.controller.js';

describe('contraseñas', () => {
  it('verifica la contraseña correcta y rechaza otra', async () => {
    const hash = await hashPassword('clave-segura-1');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('clave-segura-1', hash)).toBe(true);
    expect(await verifyPassword('clave-segura-2', hash)).toBe(false);
  });

  it('usa una sal distinta cada vez', async () => {
    expect(await hashPassword('igual')).not.toBe(await hashPassword('igual'));
  });

  it('el hash de relleno nunca coincide y un formato raro no rompe', async () => {
    expect(await verifyPassword('loquesea', DUMMY_HASH)).toBe(false);
    expect(await verifyPassword('loquesea', 'texto-raro')).toBe(false);
  });
});

describe('tokens', () => {
  it('son aleatorios y se guardan como hash', () => {
    const a = newToken();
    expect(a).not.toBe(newToken());
    expect(sha256(a)).toHaveLength(64);
    expect(sha256(a)).not.toContain(a);
  });
});

describe('itemKey', () => {
  it('ignora mayúsculas y espacios de más', () => {
    expect(itemKey(' Creep ', 'RadioHead')).toBe(itemKey('creep', 'radiohead'));
    expect(itemKey('Shoegaze')).toBe('shoegaze');
  });
});
