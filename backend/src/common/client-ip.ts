import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

// Los límites de peticiones van por persona (IP). En la nube todo llega al backend desde el frontend,
// así que el frontend manda la IP de quien navega en `x-ms-client-ip`. Solo se cree si viene con la
// clave compartida PROXY_KEY (si no, cualquiera podría inventarse una IP para saltarse los límites).
// En local, sin PROXY_KEY, se usa la IP de la conexión, como siempre.

export const CLIENT_IP_HEADER = 'x-ms-client-ip';
export const PROXY_KEY_HEADER = 'x-ms-proxy-key';

function sameKey(sent: string, expected: string): boolean {
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function clientTracker(req: Request, proxyKey = process.env.PROXY_KEY): string {
  const sent = req.headers[PROXY_KEY_HEADER];
  const ip = req.headers[CLIENT_IP_HEADER];
  if (proxyKey && typeof sent === 'string' && sameKey(sent, proxyKey) && typeof ip === 'string' && ip.trim()) {
    return ip.trim().slice(0, 64);
  }
  return req.ip ?? 'desconocida';
}
