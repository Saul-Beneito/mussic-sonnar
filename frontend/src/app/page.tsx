import Link from "next/link";
import { ButtonLink, DemoBadge, inputClass } from "@/components/ui";
import { FadeIn } from "@/components/fade-in";

function SonarVisual() {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[600px]" aria-hidden="true">
      {/* Anillos grandes y fijos que salen del vinilo y pasan por detrás del texto: unen las dos mitades */}
      {[
        { inset: "-45%", opacity: 0.4 },
        { inset: "-95%", opacity: 0.28 },
        { inset: "-150%", opacity: 0.18 },
      ].map((r) => (
        <span
          key={r.inset}
          className="pointer-events-none absolute rounded-full border border-accent/60"
          style={{ inset: r.inset, opacity: r.opacity }}
        />
      ))}
      {/* Resplandor amplio que se extiende hacia el texto */}
      <div className="pointer-events-none absolute -inset-[35%] -left-[90%] rounded-full bg-[radial-gradient(ellipse_at_65%_50%,rgba(124,58,237,0.22)_0%,rgba(124,58,237,0.08)_35%,transparent_65%)] blur-3xl" />
      <div className="absolute inset-[12%] rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.55)_0%,rgba(124,58,237,0.18)_40%,transparent_70%)] blur-2xl" />
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className="absolute inset-0 rounded-full border border-accent-soft/50"
          style={{ animation: "sonar 4.8s cubic-bezier(0.2,0.6,0.3,1) infinite", animationDelay: `${i * 1.2}s` }}
        />
      ))}
      {/* Vinilo: el disco gira despacio; la onda de la etiqueta y el brazo no giran */}
      <div className="absolute inset-[14%] rounded-full shadow-[0_0_80px_10px] shadow-accent/30">
        <svg viewBox="0 0 100 100" className="h-full w-full">
          <defs>
            <linearGradient id="vinilo-borde" x1="0" y1="100" x2="100" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#7c3aed" />
              <stop offset="1" stopColor="#c4b2ff" />
            </linearGradient>
            <linearGradient id="vinilo-brillo" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="48.5" fill="#0c0a12" stroke="url(#vinilo-borde)" strokeWidth="1.6" />
          <g className="animate-vinyl-spin" style={{ transformOrigin: "50px 50px" }}>
            {Array.from({ length: 12 }, (_, i) => (
              <circle
                key={i}
                cx="50"
                cy="50"
                r={21 + i * 2.15}
                fill="none"
                stroke="#8b5cf6"
                strokeOpacity={i % 3 === 0 ? 0.38 : 0.18}
                strokeWidth="0.35"
              />
            ))}
            {/* Reflejos de luz: al girar dejan ver el movimiento */}
            <path d="M50 50 L50 3 A47 47 0 0 1 83 16.8 Z" fill="url(#vinilo-brillo)" />
            <path d="M50 50 L50 97 A47 47 0 0 1 17 83.2 Z" fill="url(#vinilo-brillo)" opacity="0.6" />
            <circle cx="50" cy="50" r="17" fill="url(#vinilo-borde)" />
            <circle cx="50" cy="50" r="13.5" fill="none" stroke="#07060b" strokeOpacity="0.25" strokeWidth="0.5" />
          </g>
        </svg>
        {/* Onda de sonido en la etiqueta */}
        <div className="absolute inset-x-[39%] top-1/2 flex h-[13%] -translate-y-1/2 items-center justify-center gap-[3px]">
          {Array.from({ length: 9 }, (_, i) => (
            <span
              key={i}
              className="w-[3px] origin-center rounded-full bg-[#07060b]/75"
              style={{
                height: `${35 + Math.round(Math.sin(i * 0.9) * 25 + 30)}%`,
                animation: `wave ${1.1 + (i % 5) * 0.18}s ease-in-out infinite`,
                animationDelay: `${(i % 7) * -0.15}s`,
              }}
            />
          ))}
        </div>
      </div>
      {/* Brazo del tocadiscos con la aguja apoyada en los surcos */}
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]">
        <path d="M87 13 L85.5 44 L73.5 63" fill="none" stroke="#c4b2ff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="69" y="63.2" width="6.4" height="3.8" rx="0.9" fill="#c4b2ff" transform="rotate(-57 72.2 65.1)" />
        <circle cx="87" cy="13" r="5.5" fill="#0c0a12" stroke="url(#vinilo-borde)" strokeWidth="1.3" />
        <circle cx="87" cy="13" r="2" fill="#c4b2ff" />
      </svg>
    </div>
  );
}

const steps = [
  { n: "01", title: "Conecta Spotify", text: "Leemos tus artistas y canciones más escuchados. Nada más.", href: "/ajustes", cta: "Conectar" },
  { n: "02", title: "O elige tus gustos", text: "Busca artistas y géneros de referencia, sin necesidad de Spotify.", href: "/mi-musica", cta: "Elegir gustos" },
  { n: "03", title: "Descubre", text: "Recomendaciones explicadas, con prioridad a artistas emergentes.", href: "/descubrir", cta: "Ver recomendaciones" },
];

export default function Home() {
  return (
    <main className="relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 right-[-20%] h-[700px] w-[700px] rounded-full bg-accent/10 blur-[140px]" />
      <section className="relative mx-auto grid max-w-6xl items-center gap-6 px-4 pt-14 pb-16 sm:px-6 md:grid-cols-[1fr_1fr] md:gap-0 md:pt-20 md:pb-24">
        {/* El texto va por encima de los anillos y del resplandor del vinilo */}
        <FadeIn className="relative z-10">
          <h1 className="text-5xl leading-[1.02] font-semibold tracking-tight sm:text-6xl lg:text-7xl">
            Find your
            <br />
            next favorite
            <br />
            <span className="bg-gradient-to-r from-accent to-accent-soft bg-clip-text text-transparent">sound</span>
          </h1>
          <p className="mt-6 max-w-md text-lg text-muted">
            Artistas, canciones y géneros que probablemente te encanten aunque nunca los hayas escuchado.
          </p>
          <form action="/buscar" className="relative mt-8 max-w-md" role="search">
            <label htmlFor="q" className="sr-only">
              Buscar música
            </label>
            <input id="q" name="q" type="search" placeholder="Buscar música, artistas, géneros..." className={`${inputClass} pr-12`} />
            <button type="submit" aria-label="Buscar" className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-2 text-muted hover:text-foreground">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </button>
          </form>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <ButtonLink href="/descubrir">Empezar</ButtonLink>
            <Link href="/login" className="text-sm text-muted hover:text-foreground">
              Ya tengo cuenta
            </Link>
          </div>
        </FadeIn>
        <FadeIn delay={0.15} className="md:-ml-16 md:-mr-10">
          <SonarVisual />
        </FadeIn>
      </section>

      <section className="relative mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <h2 className="text-xs font-medium tracking-[0.14em] text-muted uppercase">Cómo funciona</h2>
          <DemoBadge />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <FadeIn key={s.n} delay={i * 0.08}>
              <Link href={s.href} className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-6 transition hover:border-accent/50">
                <span className="font-mono text-sm text-accent-soft">{s.n}</span>
                <h3 className="mt-4 text-xl font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-2 flex-1 text-sm text-muted">{s.text}</p>
                <span className="mt-6 text-sm text-accent-soft transition group-hover:translate-x-1">{s.cta} →</span>
              </Link>
            </FadeIn>
          ))}
        </div>
      </section>
    </main>
  );
}
