"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { olvidarSesion } from "@/components/boton-guardar";
import { inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { User } from "@/lib/types";
import { ElegirFoto } from "./elegir-foto";

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Toggle({ label, description, on, onChange }: { label: string; description: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <div>
        <p id="toggle-aprender">{label}</p>
        <p className="mt-1 text-muted">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="toggle-aprender"
        onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-accent" : "bg-line"}`}
      >
        <motion.span layout className={`absolute top-1 h-4 w-4 rounded-full bg-white ${on ? "right-1" : "left-1"}`} />
      </button>
    </div>
  );
}

function Mensaje({ result }: { result: { ok: boolean; text: string } | null }) {
  if (!result) return null;
  return (
    <span role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-muted" : "text-red-300"}`}>
      {result.text}
    </span>
  );
}

const button = "rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-60";

export function Ajustes({ user, learnFromLikes }: { user: User; learnFromLikes: boolean }) {
  const router = useRouter();
  const [profile, setProfile] = useState<{ ok: boolean; text: string } | null>(null);
  const [password, setPassword] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [learning, setLearning] = useState(learnFromLikes);
  const [privacy, setPrivacy] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  function saveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "");
    run("profile", async () => {
      try {
        await api("/auth/me", { method: "PATCH", body: { name } });
        setProfile({ ok: true, text: "Guardado" });
        router.refresh();
      } catch (err) {
        setProfile({ ok: false, text: (err as Error).message });
      }
    });
  }

  function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    run("password", async () => {
      try {
        await api("/auth/password", { body: { currentPassword: data.get("current"), newPassword: data.get("new") } });
        form.reset();
        setPassword({ ok: true, text: "Contraseña cambiada. Se han cerrado tus otras sesiones." });
      } catch (err) {
        setPassword({ ok: false, text: (err as Error).message });
      }
    });
  }

  // Se ve al momento; si no se puede guardar, vuelve a como estaba
  function changeLearning(on: boolean) {
    setLearning(on);
    run("privacy", async () => {
      try {
        await api("/me/settings", { method: "PATCH", body: { learnFromLikes: on } });
        setPrivacy({ ok: true, text: "Guardado" });
      } catch (err) {
        setLearning(!on);
        setPrivacy({ ok: false, text: (err as Error).message });
      }
    });
  }

  function logout() {
    run("logout", async () => {
      await api("/auth/logout", { method: "POST" }).catch(() => undefined);
      olvidarSesion();
      router.push("/");
      router.refresh();
    });
  }

  function deleteAccount(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const pwd = String(new FormData(e.currentTarget).get("password") ?? "");
    run("delete", async () => {
      try {
        await api("/auth/me", { method: "DELETE", body: { password: pwd } });
        olvidarSesion();
        router.push("/");
        router.refresh();
      } catch (err) {
        setDeleteError((err as Error).message);
      }
    });
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <Card title="Foto de perfil" description="La foto de un artista o la portada de un álbum. La verán tus amigos.">
          <ElegirFoto initial={user.avatar ?? null} seed={user.username ?? user.id} />
        </Card>
      </div>
      <Card title="Datos de la cuenta">
        <form className="space-y-4" onSubmit={saveProfile}>
          <div>
            <label htmlFor="name" className="mb-1.5 block text-sm">
              Nombre
            </label>
            <input id="name" name="name" defaultValue={user.name ?? ""} maxLength={60} className={inputClass} autoComplete="name" />
          </div>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm">
              Email
            </label>
            <input id="email" type="email" value={user.email ?? ""} readOnly className={`${inputClass} text-muted`} />
          </div>
          <div className="flex items-center gap-4">
            <button type="submit" disabled={busy === "profile"} className={button}>
              Guardar cambios
            </button>
            <Mensaje result={profile} />
          </div>
        </form>
      </Card>

      <Card title="Contraseña">
        <form className="space-y-4" onSubmit={changePassword}>
          <div>
            <label htmlFor="current" className="mb-1.5 block text-sm">
              Contraseña actual
            </label>
            <input id="current" name="current" type="password" required autoComplete="current-password" className={inputClass} />
          </div>
          <div>
            <label htmlFor="new" className="mb-1.5 block text-sm">
              Contraseña nueva
            </label>
            <input id="new" name="new" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={busy === "password"} className={button}>
              Cambiar contraseña
            </button>
            <Mensaje result={password} />
          </div>
        </form>
      </Card>

      <Card title="Importar mis gustos" description="Trae lo que ya escuchas en Spotify, Apple Music, YouTube Music o una lista, o quita lo que importaste.">
        <Link href="/importar" className={`inline-block ${button}`}>
          Importar o quitar
        </Link>
      </Card>

      <Card title="Privacidad">
        <Toggle
          label="Usar mis favoritos para mejorar las recomendaciones"
          description="Si lo apagas, tus me gusta no cambian lo que te recomendamos. Lo que marcas con «no me gusta» sigue sin recomendarse."
          on={learning}
          onChange={changeLearning}
        />
        <div className="mt-3">
          <Mensaje result={privacy} />
        </div>
        <p className="mt-3 text-sm text-muted">
          Si al importar guardaste cuántas veces escuchas cada canción, puedes verlo y borrarlo en{" "}
          <Link href="/mi-musica" className="text-accent-soft hover:underline">
            Mi Música
          </Link>
          .
        </p>
      </Card>

      <Card title="Sesión y cuenta">
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={logout} disabled={busy === "logout"} className="rounded-xl border border-line px-5 py-2.5 text-sm hover:border-accent/60">
            Cerrar sesión
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-xl border border-red-400/40 px-5 py-2.5 text-sm text-red-300 hover:bg-red-400/10"
          >
            Eliminar cuenta
          </button>
        </div>
        <AnimatePresence>
          {confirmDelete && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <form onSubmit={deleteAccount} role="alertdialog" aria-label="Confirmar eliminación" className="mt-4 rounded-xl border border-red-400/40 bg-red-400/5 p-4 text-sm">
                <p>Se borrarán tu cuenta, tus gustos y tus favoritos. No se puede deshacer.</p>
                <label htmlFor="delete-password" className="mt-3 mb-1.5 block">
                  Escribe tu contraseña para confirmar
                </label>
                <input id="delete-password" name="password" type="password" required autoComplete="current-password" className={inputClass} />
                {deleteError && (
                  <p role="alert" className="mt-2 text-red-300">
                    {deleteError}
                  </p>
                )}
                <div className="mt-3 flex gap-3">
                  <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg border border-line px-4 py-2 hover:border-foreground/40">
                    Cancelar
                  </button>
                  <button type="submit" disabled={busy === "delete"} className="rounded-lg bg-red-500/80 px-4 py-2 text-white hover:bg-red-500 disabled:opacity-60">
                    Sí, eliminar mi cuenta
                  </button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
    </div>
  );
}
