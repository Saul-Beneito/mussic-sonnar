import { isDeezerImage, readAvatar } from './avatar.js';

describe('foto de perfil', () => {
  it('solo acepta portadas del CDN de Deezer por https', () => {
    expect(isDeezerImage('https://cdn-images.dzcdn.net/images/cover/abc/1000x1000-000000-80-0-0.jpg')).toBe(true);
    expect(isDeezerImage('https://e-cdns-images.dzcdn.net/images/cover/x.jpg')).toBe(true);
    expect(isDeezerImage('http://cdn-images.dzcdn.net/x.jpg')).toBe(false);
    expect(isDeezerImage('https://dzcdn.net.malo.com/x.jpg')).toBe(false);
    expect(isDeezerImage('no es una url')).toBe(false);
  });

  it('lee lo guardado y descarta lo que no tiene la forma esperada', () => {
    expect(readAvatar({ kind: 'ARTIST', name: 'Ronnie James Dio' })).toEqual({ kind: 'ARTIST', name: 'Ronnie James Dio' });
    const album = { kind: 'ALBUM', name: 'Holy Diver', artist: 'Dio', image: 'https://cdn-images.dzcdn.net/images/cover/a.jpg' };
    expect(readAvatar(album)).toEqual(album);
    expect(readAvatar({ ...album, image: 'https://otro.com/a.jpg' })).toBeNull();
    expect(readAvatar({ kind: 'ALBUM', name: 'Holy Diver' })).toBeNull();
    expect(readAvatar({ kind: 'OTRO', name: 'x' })).toBeNull();
    expect(readAvatar(null)).toBeNull();
    expect(readAvatar('texto')).toBeNull();
  });
});
