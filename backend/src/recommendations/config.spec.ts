import { readFileSync } from 'node:fs';
import { DEFAULT_CONFIG, loadConfig, parseConfig } from './config.js';

describe('configuración de las recomendaciones', () => {
  it('el archivo del proyecto es válido', () => {
    expect(typeof parseConfig(readFileSync('config/recomendaciones.json', 'utf8'))).toBe('object');
  });

  it('rechaza pesos fuera de rango y JSON roto', () => {
    expect(parseConfig(JSON.stringify({ ...DEFAULT_CONFIG, parteSonido: 3 }))).toContain('parteSonido');
    expect(typeof parseConfig('{')).toBe('string');
  });

  it('si no hay archivo, usa los valores por defecto', () => {
    expect(loadConfig('no-existe.json')).toEqual(DEFAULT_CONFIG);
  });
});
