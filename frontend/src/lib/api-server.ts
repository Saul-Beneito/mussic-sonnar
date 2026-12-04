import { cookies, headers } from "next/headers";
import { API_URL, withClientIp } from "./backend";
import type { Favorite, Taste, User, ListenSummary } from "./types";

// Llamadas al backend desde componentes de servidor. Reenvían la cookie de sesión del navegador.
// Se usan dentro de <Suspense>, porque leer cookies hace la página dinámica.


// `timeoutMs`: cuánto esperar al backend (las recomendaciones pueden tardar más la primera vez)
export async function apiGet<T>(path: string, timeoutMs = 15000): Promise<T | null> {
  const cookieHeader = (await cookies()).toString();
  const sent = withClientIp(new Headers(), await headers());
  if (cookieHeader) sent.set("cookie", cookieHeader);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: sent,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<User | null> {
  const store = await cookies();
  if (!store.has("ms_session")) return null;
  return (await apiGet<{ user: User }>("/auth/me"))?.user ?? null;
}

export async function getTastes(): Promise<Taste[]> {
  return (await apiGet<{ items: Taste[] }>("/me/tastes"))?.items ?? [];
}

export async function getFavorites(): Promise<Favorite[]> {
  return (await apiGet<{ items: Favorite[] }>("/me/favorites"))?.items ?? [];
}

export async function getListens(): Promise<ListenSummary | null> {
  return apiGet<ListenSummary>("/me/listens");
}
