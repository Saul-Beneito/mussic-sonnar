// Nombre de usuario público (@nombre): en minúsculas, sin espacios, de 3 a 20 letras, números, puntos o guiones bajos.
export const USERNAME_RULES = 'Usa de 3 a 20 letras sin acentos, números, puntos o guiones bajos, empezando por letra o número';

const VALID = /^[a-z0-9][a-z0-9._]{2,19}$/;

// Lo que escribe la persona: sin la arroba delante, sin espacios a los lados y en minúsculas
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return VALID.test(username);
}
