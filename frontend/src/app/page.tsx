import Link from "next/link";
import { DemoBadge } from "@/components/ui";
import { FadeIn } from "@/components/fade-in";
import { SynthwaveHero } from "@/components/synthwave-hero";

const steps = [
  { n: "01", title: "Importa lo que escuchas", text: "Desde Spotify, Apple Music, YouTube Music, Last.fm o una lista. Sin contraseñas.", href: "/importar", cta: "Importar" },
  { n: "02", title: "O haz el test de gustos", text: "Géneros, artistas y canciones que te gustan, sin necesidad de cuenta.", href: "/test", cta: "Hacer el test" },
  { n: "03", title: "Descubre", text: "Recomendaciones explicadas, con prioridad a artistas emergentes.", href: "/descubrir", cta: "Ver recomendaciones" },
];

export default function Home() {
  return (
    <main className="relative overflow-hidden">
      <SynthwaveHero />

      <section className="relative mx-auto max-w-6xl px-4 pt-16 pb-20 sm:px-6">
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
