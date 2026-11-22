// Llamadas al backend desde el navegador, a través del proxy /api de Next.

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T = void>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? (options.body ? "POST" : "GET"),
      headers: options.body ? { "content-type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("No hay conexión con el servidor. Comprueba que el backend está en marcha.", 0);
  }
  if (!res.ok) {
    let message = "Algo ha fallado. Prueba de nuevo.";
    try {
      const data = (await res.json()) as { message?: string | string[] };
      if (res.status === 429) message = "Demasiados intentos. Espera un minuto y prueba de nuevo.";
      else if (typeof data.message === "string") message = data.message;
      else if (Array.isArray(data.message) && data.message[0]) message = data.message[0];
    } catch {
      // respuesta sin JSON
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
