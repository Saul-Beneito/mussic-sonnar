"use client";

import { useEffect, useRef, useState } from "react";
import { CoverArt } from "./cover-art";

// Foto real del artista (la busca el backend en Deezer). Mientras carga, o si no hay foto,
// se ve la portada generada de siempre.
export function ArtistImage({
  name,
  size = "big",
  variant = "artist",
  className = "",
  imgClassName = "",
}: {
  name: string;
  size?: "big" | "xl";
  variant?: "artist" | "genre";
  className?: string;
  imgClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Si falla (por ejemplo, Deezer está saturado un momento), se reintenta una vez a los 3 s
  const [retry, setRetry] = useState(0);
  const onError = () => {
    if (retry === 0) setTimeout(() => setRetry(1), 3000);
    else setFailed(true);
  };
  const ref = useRef<HTMLImageElement>(null);

  // Si la imagen falló o cargó antes de que React se enganchara, sus eventos ya pasaron
  useEffect(() => {
    const img = ref.current;
    if (img?.complete) {
      if (img.naturalWidth === 0) setTimeout(() => setRetry(1), 3000);
      else setLoaded(true);
    }
  }, []);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <CoverArt seed={name.toLowerCase()} variant={variant} className="absolute inset-0 h-full w-full" />
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element -- la foto la sirve nuestro backend (viene de Deezer)
        <img
          ref={ref}
          key={retry}
          src={`/api/music/artist-image?name=${encodeURIComponent(name)}&size=${size}${retry ? "&reintento=1" : ""}`}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={onError}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"} ${imgClassName}`}
        />
      )}
    </div>
  );
}
