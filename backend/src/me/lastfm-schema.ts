import { z } from 'zod';

// Cuenta de Last.fm de la que importar
export const LastfmSchema = z.object({
  user: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9_-]{1,14}$/, 'Ese nombre de usuario no es válido. Escribe solo el nombre, sin espacios ni enlaces.'),
  period: z.enum(['overall', '12month', '6month', '1month']).default('overall'),
});
