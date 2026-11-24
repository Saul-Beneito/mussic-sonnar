// Idiomas que se pueden elegir para las recomendaciones (los mismos códigos que el backend).

export const IDIOMAS: { code: string; label: string }[] = [
  { code: "es", label: "Español" },
  { code: "en", label: "Inglés" },
  { code: "ca", label: "Catalán" },
  { code: "gl", label: "Gallego" },
  { code: "eu", label: "Euskera" },
  { code: "pt", label: "Portugués" },
  { code: "fr", label: "Francés" },
  { code: "it", label: "Italiano" },
  { code: "de", label: "Alemán" },
  { code: "ja", label: "Japonés" },
  { code: "ko", label: "Coreano" },
  { code: "zh", label: "Chino" },
  { code: "ru", label: "Ruso" },
  { code: "uk", label: "Ucraniano" },
  { code: "ar", label: "Árabe" },
  { code: "tr", label: "Turco" },
  { code: "el", label: "Griego" },
  { code: "he", label: "Hebreo" },
  { code: "hi", label: "Hindi" },
  { code: "nl", label: "Neerlandés" },
  { code: "sv", label: "Sueco" },
  { code: "is", label: "Islandés" },
  { code: "pl", label: "Polaco" },
  { code: "zxx", label: "Instrumental (sin voz)" },
];

export const idiomaLabel = (code: string) => IDIOMAS.find((i) => i.code === code)?.label ?? code;

// "Español, Inglés y Catalán", o "Todos"
export function idiomasTexto(codes: string[]): string {
  if (codes.length === 0) return "Todos";
  const names = codes.map(idiomaLabel);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} y ${names.at(-1)!.toLowerCase()}`;
}
