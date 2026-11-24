import type { Features } from './profile.js';

// Fuente de los perfiles de sonido. Hoy es ReccoBeats; si deja de servir, basta con otra clase
// que cumpla esta interfaz (por ejemplo, Soundcharts).
export abstract class SoundProvider {
  // Características de las canciones de un artista. [] = no hay datos.
  // Si el servicio no responde, lanza un error (para no guardarlo como "no hay datos").
  abstract artistFeatures(name: string): Promise<Features[]>;
}
