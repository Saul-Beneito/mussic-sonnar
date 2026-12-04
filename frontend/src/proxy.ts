import { NextResponse, type NextRequest } from "next/server";
import { API_URL, withClientIp } from "@/lib/backend";

// /api/... se reenvía al backend: así la cookie de sesión es del mismo origen que la web y no hace
// falta CORS. Se hace aquí y no en next.config porque allí la dirección del backend se fija al compilar.
//
// Usuario invitado automático: si alguien abre una página sin cookie de sesión, se le crea una
// cuenta de invitado en el backend antes de pintar la página, para que desde la primera visita
// pueda hacer el test, guardar gustos y ver recomendaciones sin registrarse.

const COOKIE = "ms_session";
const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|curl|wget/i;

function toBackend(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const target = new URL(pathname.slice("/api".length) + search, API_URL);
  const headers = withClientIp(new Headers(request.headers), request.headers);
  return NextResponse.rewrite(target, { request: { headers } });
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) return toBackend(request);
  if (request.cookies.has(COOKIE)) return NextResponse.next();
  // No se crean invitados para precargas de enlaces ni para robots
  const h = request.headers;
  if (h.get("next-router-prefetch") || h.get("purpose") === "prefetch" || BOTS.test(h.get("user-agent") ?? "")) {
    return NextResponse.next();
  }

  let token: string | undefined;
  try {
    const res = await fetch(`${API_URL}/auth/guest`, { method: "POST", headers: withClientIp(new Headers(), h), signal: AbortSignal.timeout(3000) });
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
  // /api (al backend) y las páginas: ni archivos de Next, ni imágenes u otros archivos con extensión
  matcher: ["/api/:path*", "/((?!api|_next/static|_next/image|.*\\..*).*)"],
};
