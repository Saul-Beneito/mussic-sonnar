import { describe, expect, it } from "vitest";
import { advance, append, initialState, reload, share } from "../src/lib/progreso";
import type { Progress, RecommendationsResult } from "../src/lib/types";

const rec = (name: string, score = 80) => ({ name, score, reason: "", listeners: 1, tags: [], emerging: false });
const result = (artists: string[], languages: string[] = []): RecommendationsResult =>
  ({
    empty: false,
    defaultMode: "parecidos",
    modes: { parecidos: artists.map((a) => rec(a)), descubrimiento: [], fuera: [] },
    tracks: [],
    albums: [],
    newGenres: [],
    languages,
    languagesPending: 0,
  }) as unknown as RecommendationsResult;
const progress = (job: string, version: number, artists: string[], done = false, languages: string[] = []): Progress => ({ job, version, done, stage: done ? "listo" : "artistas", result: result(artists, languages) });
const names = (s: { data: RecommendationsResult }) => s.data.modes.parecidos.map((r) => r.name);

describe("recomendaciones por partes", () => {
  it("lo que ya se ve no se mueve y lo nuevo va debajo", () => {
    const key = (x: string) => x;
    expect(append(["a", "b"], ["c", "b", "a", "d"], key)).toEqual(["a", "b", "c", "d"]);
    // Uno que ya no está en la lista buena se queda, sin pasarse del total
    expect(append(["a", "x"], ["b", "a", "c"], key)).toEqual(["a", "x", "b"]);
    expect(append([], ["a"], key)).toEqual(["a"]);
  });

  it("va sumando hasta terminar", () => {
    let s = initialState(progress("1", 0, []));
    s = advance(s, progress("1", 1, ["a", "b"]));
    s = advance(s, progress("1", 2, ["c", "a", "b"], true));
    expect(names(s)).toEqual(["a", "b", "c"]);
    expect(s.done).toBe(true);
    expect(share(s)).toBe(100);
  });

  it("si cambian los gustos a mitad, empieza de nuevo", () => {
    const s = advance(initialState(progress("1", 3, ["a"])), progress("2", 0, ["z"]));
    expect(names(s)).toEqual(["z"]);
  });

  it("tras un me gusta se deja lo de antes hasta tener lo nuevo; con otro idioma no", () => {
    const done = initialState(progress("1", 5, ["a", "b"], true));
    let s = reload(done, progress("2", 0, []));
    expect(names(s)).toEqual(["a", "b"]);
    s = advance(s, progress("2", 1, ["z"]));
    expect(names(s)).toEqual(["a", "b"]);
    s = advance(s, progress("2", 2, ["z", "y"], true));
    expect(names(s)).toEqual(["z", "y"]);
    expect(names(reload(done, progress("3", 0, [], false, ["ca"])))).toEqual([]);
  });
});
