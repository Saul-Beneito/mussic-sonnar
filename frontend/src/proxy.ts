import { NextResponse, type NextRequest } from "next/server";

// Usuario invitado automático: si alguien abre una página sin cookie de sesión, se le crea una
// cuenta de invitado en el backend antes de pintar la página, para que desde la primera visita
// pueda hacer el test, guardar gustos y ver recomendaciones sin registrarse.

const API_URL = process.env.API_URL ?? "http://localhost:4000";
const COOKIE = "ms_session";
const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|curl|wget/i;

export async function proxy(request: NextRequest) {
  if (request.cookies.has(COOKIE)) return NextResponse.next();
  // No se crean invitados para precargas de enlaces ni para robots
  const h = request.headers;
  if (h.get("next-router-prefetch") || h.get("purpose") === "prefetch" || BOTS.test(h.get("user-agent") ?? "")) {
    return NextResponse.next();
  }

  let token: string | undefined;
  try {
    const res = await fetch(`${API_URL}/auth/guest`, { method: "POST", signal: AbortSignal.timeout(3000) });
    token = res.headers
      .getSetCookie()
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.split(";")[0]
      .slice(COOKIE.length + 1);
  } catch {
    // Backend apagado: la página se pinta sin sesión
  }
  if (!token) return NextResponse.next();

  // La página de esta misma petición ya ve la sesión nueva...
  const headers = new Headers(h);
  headers.set("cookie", [h.get("cookie"), `${COOKIE}=${token}`].filter(Boolean).join("; "));
  const response = NextResponse.next({ request: { headers } });
  // ...y el navegador la guarda para las siguientes
  response.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
  return response;
}

export const config = {
  // Solo páginas: ni /api, ni archivos de Next, ni imágenes u otros archivos con extensión
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};
