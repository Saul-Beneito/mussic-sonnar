// Dirección del backend y cabeceras para llamarlo desde el servidor de Next.
// Se leen al arrancar (no al compilar), así la misma imagen vale en local y en Google Cloud.

export const API_URL = process.env.API_URL ?? "http://localhost:4000";

// Clave compartida con el backend para que se fíe de la IP que le mandamos (ver backend/src/common/client-ip.ts)
const PROXY_KEY = process.env.PROXY_KEY;
const CLIENT_IP = "x-ms-client-ip";
const KEY = "x-ms-proxy-key";

// IP de quien navega. Google Cloud Run añade la IP real al final de X-Forwarded-For
// (lo que haya antes lo puede haber escrito el propio navegador).
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  const last = forwarded?.split(",").at(-1)?.trim();
  return last || headers.get("x-real-ip");
}

// Añade la IP y la clave (si hay clave configurada) y quita las que pudiera mandar el navegador
export function withClientIp(target: Headers, incoming: Headers): Headers {
  target.delete(CLIENT_IP);
  target.delete(KEY);
  const ip = clientIp(incoming);
  if (PROXY_KEY && ip) {
    target.set(CLIENT_IP, ip);
    target.set(KEY, PROXY_KEY);
  }
  return target;
}
