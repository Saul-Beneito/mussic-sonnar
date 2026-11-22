import { pickPreview } from './previews.service.js';

describe('fragmentos de canciones', () => {
  const results = [
    { title: 'Alison (Live)', preview: 'https://x/live.mp3', artist: { name: 'Tribute Band' } },
    { title: 'Alison', preview: 'https://x/alison.mp3', artist: { name: 'Slowdive' } },
  ];

  it('solo acepta la canción del mismo artista', () => {
    expect(pickPreview('slowdive', 'Alison - 2005 Remaster', results)).toBe('https://x/alison.mp3');
    expect(pickPreview('Slowdive', 'Machine Gun', results)).toBeNull();
    expect(pickPreview('Otro', 'Alison', results)).toBeNull();
  });

  it('descarta resultados sin fragmento', () => {
    expect(pickPreview('Slowdive', 'Alison', [{ title: 'Alison', preview: '', artist: { name: 'Slowdive' } }])).toBeNull();
  });
});
