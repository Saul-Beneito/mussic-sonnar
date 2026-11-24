import { pipeline, Readable, type Writable } from 'node:stream';

// Archivos de otros servidores (fotos y fragmentos de Deezer) que se envían al navegador según llegan.

// El límite de tiempo es solo hasta que el servidor responde. Durante el envío no lo hay: el navegador puede
// ir despacio a propósito (pestaña en segundo plano, audio en pausa). null = no ha respondido.
export async function fetchUpstream(url: string, headers: Record<string, string>, timeoutMs: number, res: Writable): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // Si el navegador se va, se deja de descargar
  res.once('close', () => controller.abort());
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// `pipeline` (y no `.pipe`) para que un corte a medias cierre la respuesta en vez de tumbar el backend
export function sendBody(body: ReadableStream<Uint8Array>, res: Writable): void {
  pipeline(Readable.fromWeb(body as import('node:stream/web').ReadableStream), res, () => undefined);
}
