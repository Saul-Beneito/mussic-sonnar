import Link from "next/link";
import { Suspense } from "react";
import { getTastes } from "@/lib/api-server";
import "../app/synthwave.css";

// Portada synthwave del inicio (elegida entre las propuestas de docs/estilos).
// El vinilo hace de sol: gira tras el horizonte, con su reflejo sobre una rejilla de neón que avanza.

// Estrellas en posiciones fijas (generador con semilla) para que servidor y navegador pinten lo mismo
const estrellas = (() => {
  let s = 7;
  const r = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  return Array.from({ length: 70 }, () => ({
    left: +(r() * 100).toFixed(2),
    top: +(r() * 60).toFixed(2),
    delay: +(-r() * 3).toFixed(2),
    dur: +(2 + r() * 3).toFixed(2),
    big: r() < 0.2,
  }));
})();

const ondas = [
  { x: 41, y: 46, h: 8, d: -0.1 },
  { x: 44, y: 43, h: 14, d: -0.4 },
  { x: 47, y: 41, h: 18, d: -0.2 },
  { x: 50, y: 44, h: 12, d: -0.6 },
  { x: 53, y: 42, h: 16, d: -0.3 },
  { x: 56, y: 45, h: 10, d: -0.5 },
];

// Elegir los gustos, o editarlos si ya hay
function BotonGustos({ editar }: { editar: boolean }) {
  return (
    <>
      <Link
        href={editar ? "/mi-musica" : "/test"}
        className="sw-boton inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-white shadow-[0_0_24px_#e14fd155] transition hover:scale-[1.03] sm:text-base"
      >
        {editar ? "Editar mis gustos" : "Elegir mis gustos"}
      </Link>
      <p className="mt-2.5 max-w-[240px] text-xs leading-snug text-[#c9bfe6] [text-shadow:0_1px_8px_#07060b] sm:text-[13px]">
        {editar ? "Añade o quita los géneros, artistas y canciones que ya has elegido." : "Un test rápido con tus géneros, artistas y canciones favoritos. Sin cuenta."}
      </p>
    </>
  );
}

async function BotonGustosUsuario() {
  return <BotonGustos editar={(await getTastes()).length > 0} />;
}

function Disco() {
  return (
    <g className="sw-disco">
      <circle cx="50" cy="50" r="48.5" fill="#0c0a12" stroke="url(#sw-borde)" strokeWidth="1.6" />
      <g fill="none" stroke="#a78bfa" strokeWidth=".35">
        {[21, 24, 27, 30, 33, 36, 39, 42, 45].map((r, i) => (
          <circle key={r} cx="50" cy="50" r={r} strokeOpacity={i % 2 ? 0.2 : 0.4} />
        ))}
      </g>
      <path d="M50 50 L50 3 A47 47 0 0 1 83 16.8 Z" fill="url(#sw-brillo)" />
      <path d="M50 50 L50 97 A47 47 0 0 1 17 83.2 Z" fill="url(#sw-brillo)" opacity=".6" />
      <circle cx="50" cy="50" r="17" fill="url(#sw-borde)" />
    </g>
  );
}

export function SynthwaveHero() {
  return (
    <section className="sw" aria-labelledby="sw-titulo">
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <linearGradient id="sw-borde" x1="0" y1="100" x2="100" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#7c3aed" />
            <stop offset="1" stopColor="#e9b8ff" />
          </linearGradient>
          <linearGradient id="sw-brillo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".16" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      <div aria-hidden="true">
        {estrellas.map((e, i) => (
          <span
            key={i}
            className="sw-estrella"
            style={{
              left: `${e.left}%`,
              top: `${e.top}%`,
              animationDelay: `${e.delay}s`,
              animationDuration: `${e.dur}s`,
              ...(e.big ? { width: 3, height: 3 } : {}),
            }}
          />
        ))}
        <div className="sw-halo" />

        <svg className="sw-sol" viewBox="0 0 100 100">
          <Disco />
          <g className="sw-onda" fill="#07060b" fillOpacity=".75">
            {ondas.map((o) => (
              <rect key={o.x} x={o.x} y={o.y} width="1.6" height={o.h} rx=".8" style={{ animationDelay: `${o.d}s` }} />
            ))}
          </g>
          {/* Brazo original: la aguja baja hasta la parte inferior derecha del disco */}
          <path d="M87 13 L85.5 44 L73.5 63" fill="none" stroke="#e9d5ff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="69" y="63.2" width="6.4" height="3.8" rx=".9" fill="#e9d5ff" transform="rotate(-57 72.2 65.1)" />
          <circle cx="87" cy="13" r="5.5" fill="#0c0a12" stroke="url(#sw-borde)" strokeWidth="1.3" />
          <circle cx="87" cy="13" r="2" fill="#e9d5ff" />
        </svg>
        <svg className="sw-reflejo" viewBox="0 0 100 100">
          <Disco />
        </svg>

        <div className="sw-suelo">
          <div className="sw-rejilla" />
        </div>
        <div className="sw-niebla" />
        <div className="sw-horizonte" />
      </div>

      {/* Texto */}
      <div className="absolute inset-x-0 top-[clamp(40px,7svh,80px)] z-10 px-4 text-center">
        <h1 id="sw-titulo" className="sw-titulo">
          Find your next
          <br />
          favorite sound
        </h1>
        <p className="mx-auto mt-3.5 max-w-xl text-[15px] text-[#c9bfe6] md:text-lg">
          Artistas, canciones y géneros que probablemente te encanten aunque nunca los hayas escuchado.
        </p>
      </div>

      {/* Dos caminos para empezar, sobre el suelo */}
      <div className="absolute inset-x-0 bottom-[clamp(20px,5svh,56px)] z-10 px-4">
        <div className="mx-auto flex w-full max-w-[600px] items-start justify-center gap-3 sm:gap-5">
          <div className="flex flex-1 flex-col items-center text-center">
            <Suspense fallback={<BotonGustos editar={false} />}>
              <BotonGustosUsuario />
            </Suspense>
          </div>

          <div className="flex flex-1 flex-col items-center text-center">
            <Link
              href="/importar"
              className="inline-flex h-12 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#0a0614cc] px-3 text-[13px] font-semibold text-white ring-1 ring-[#c084fc]/70 backdrop-blur transition hover:scale-[1.03] hover:bg-[#c084fc]/20 sm:gap-2 sm:px-4 sm:text-base"
            >
              <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14" />
              </svg>
              Importar mis gustos
            </Link>
            <p className="mt-2.5 max-w-[240px] text-xs leading-snug text-[#c9bfe6] [text-shadow:0_1px_8px_#07060b] sm:text-[13px]">
              Desde Spotify, Apple Music, YouTube Music, Last.fm o una lista.
            </p>
          </div>
        </div>
        <nav aria-label="Cuenta" className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-1 text-sm">
          <Link
            href="/registro"
            className="justify-self-end rounded-full px-3 py-1.5 font-medium text-[#e9d5ff] underline decoration-[#c084fc88] underline-offset-4 transition hover:bg-white/10 hover:text-white hover:decoration-[#e14fd1]"
          >
            Registrarse
          </Link>
          <span className="text-[#a99ccb]" aria-hidden="true">
            /
          </span>
          <Link
            href="/login"
            className="justify-self-start rounded-full px-3 py-1.5 font-medium text-[#e9d5ff] underline decoration-[#c084fc88] underline-offset-4 transition hover:bg-white/10 hover:text-white hover:decoration-[#e14fd1]"
          >
            Ya tengo cuenta
          </Link>
        </nav>
      </div>
    </section>
  );
}
