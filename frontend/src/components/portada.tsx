"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { CoverArt } from "./cover-art";

// Portada de un álbum. Si no hay imagen o falla al cargar (a veces el optimizador de imágenes
// tarda demasiado la primera vez), se ve la portada generada en vez de una imagen rota.
export function Portada({
  src,
  seed,
  alt,
  sizes,
  priority = false,
}: {
  src: string | null;
  seed: string;
  alt: string;
  sizes: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  // Si falló antes de que React se enganchara, el evento ya pasó
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  if (!src || failed) return <CoverArt seed={seed} className="h-full w-full" />;
  return <Image ref={ref} src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" onError={() => setFailed(true)} />;
}
