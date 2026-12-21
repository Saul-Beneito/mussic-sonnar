"use client";

import type { ReactNode } from "react";
import type { Avatar } from "@/lib/types";
import { ArtistImage } from "./artist-image";
import { CoverArt } from "./cover-art";
import { Portada } from "./portada";

// Lo guardado puede venir de una versión anterior: solo se usa si tiene la forma esperada
export function avatarOk(a: unknown): a is Avatar {
  if (!a || typeof a !== "object") return false;
  const v = a as Record<string, unknown>;
  if (typeof v.name !== "string" || !v.name) return false;
  return v.kind === "ARTIST" || (v.kind === "ALBUM" && typeof v.artist === "string" && typeof v.image === "string");
}

// Qué es la foto, para leerlo en voz alta o al pasar el ratón
export const avatarLabel = (a: Avatar) => (a.kind === "ARTIST" ? a.name : `${a.name} · ${a.artist}`);

// Foto de perfil: la foto del artista o la portada del álbum elegidos. Sin foto, lo que se pase en
// `fallback` (las iniciales) o el dibujo de siempre a partir de `seed`.
export function FotoPerfil({ avatar, seed, fallback, className = "" }: { avatar?: Avatar | null; seed: string; fallback?: ReactNode; className?: string }) {
  if (avatarOk(avatar) && avatar.kind === "ARTIST") return <ArtistImage name={avatar.name} className={className} />;
  if (avatarOk(avatar) && avatar.kind === "ALBUM") {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <Portada src={avatar.image} seed={`${avatar.artist}${avatar.name}`} alt="" sizes="160px" />
      </div>
    );
  }
  if (fallback) return <>{fallback}</>;
  return <CoverArt seed={seed} variant="avatar" className={className} />;
}
