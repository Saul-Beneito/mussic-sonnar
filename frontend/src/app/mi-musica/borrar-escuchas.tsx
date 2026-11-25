"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";

const plain = "rounded-full border border-line px-4 py-1.5 text-sm hover:border-accent/60 disabled:opacity-60";

export function BorrarEscuchas() {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api("/me/listens", { method: "DELETE" });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
      {confirm ? (
        <>
          <span>¿Borrar todas tus escuchas guardadas? Tus gustos se quedan.</span>
          <button type="button" disabled={busy} onClick={remove} className="rounded-full border border-red-400/40 px-4 py-1.5 text-red-300 hover:bg-red-400/10 disabled:opacity-60">
            {busy ? "Borrando…" : "Sí, borrar"}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirm(false)} className={plain}>
            Cancelar
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className={plain}>
          Borrar mis escuchas
        </button>
      )}
      {error && (
        <span role="alert" className="text-red-300">
          {error}
        </span>
      )}
    </div>
  );
}
