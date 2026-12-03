import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

// Pesos del algoritmo. Se cambian en backend/config/recomendaciones.json, sin tocar el código ni
// reiniciar. Si el archivo falta o tiene un error, se usan estos mismos valores y se avisa en la consola.

const share = z.number().min(0).max(1);
const Weights = z
  .object({ genero: share, musical: share, relacionados: share, descubrimiento: share })
  .refine((w) => w.genero + w.musical + w.relacionados + w.descubrimiento > 0, 'Algún peso debe ser mayor que 0');

const ConfigSchema = z.object({
  modos: z.object({ parecidos: Weights, descubrimiento: Weights, fuera: Weights }),
  // Del criterio "musical", qué parte es el perfil de sonido (el resto, los artistas relacionados)
  parteSonido: share,
  // Del criterio "descubrimiento", qué parte es no haberse recomendado antes (el resto, tener pocos fans)
  parteNovedad: share,
  // Cuánto sube o baja la puntuación según la energía elegida en el test
  efectoEnergia: share,
  // Cuánto baja lo muy parecido a algo que no te gusta
  castigoNoMeGusta: share,
  // Por debajo de estos fans en Deezer, un artista es emergente
  oyentesEmergente: z.number().int().positive(),
});
export type RecommendationConfig = z.infer<typeof ConfigSchema>;

export const DEFAULT_CONFIG: RecommendationConfig = {
  modos: {
    parecidos: { genero: 0.35, musical: 0.35, relacionados: 0.25, descubrimiento: 0.05 },
    descubrimiento: { genero: 0.3, musical: 0.3, relacionados: 0.2, descubrimiento: 0.2 },
    fuera: { genero: 0.1, musical: 0.2, relacionados: 0.1, descubrimiento: 0.6 },
  },
  parteSonido: 0.5,
  parteNovedad: 0.2,
  efectoEnergia: 0.3,
  castigoNoMeGusta: 0.6,
  oyentesEmergente: 15_000,
};

const logger = new Logger('Configuración');
let lastError = '';

// Devuelve la configuración, o un texto con el motivo si no es válida
export function parseConfig(text: string): RecommendationConfig | string {
  try {
    const r = ConfigSchema.safeParse(JSON.parse(text));
    return r.success ? r.data : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  } catch (err) {
    return (err as Error).message;
  }
}

export function loadConfig(path = join(process.cwd(), 'config', 'recomendaciones.json')): RecommendationConfig {
  let parsed: RecommendationConfig | string;
  try {
    parsed = parseConfig(readFileSync(path, 'utf8'));
  } catch (err) {
    parsed = (err as Error).message;
  }
  if (typeof parsed !== 'string') {
    lastError = '';
    return parsed;
  }
  if (parsed !== lastError) logger.warn(`recomendaciones.json no es válido y se usan los pesos por defecto: ${parsed}`);
  lastError = parsed;
  return DEFAULT_CONFIG;
}
