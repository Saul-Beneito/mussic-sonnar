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
  it("siempre de más a menos afinidad, también lo que llega después", () => {
    const step = (version: number, artists: [string, number][], tracks: [string, number][], albums: string[]): Progress => {
      const p = progress("1", version, []);
      p.result.modes.parecidos = artists.map(([n, s]) => rec(n, s));
      p.result.tracks = tracks.map(([name, score]) => ({ name, artist: "x", score, reason: "" })) as RecommendationsResult["tracks"];
      p.result.albums = albums.map((artist) => ({ name: `Disco de ${artist}`, artist, image: null, reason: "" }));
      return p;
    };
    let s = initialState(step(1, [["b", 50], ["c", 40]], [["t2", 30], ["t1", 60]], ["c", "b"]));
    expect(s.data.tracks.map((t) => t.name)).toEqual(["t1", "t2"]);
    expect(s.data.albums.map((a) => a.artist)).toEqual(["b", "c"]);
    // "c" sube con los datos nuevos y "a" entra el primero
    s = advance(s, step(2, [["a", 90], ["c", 70], ["b", 50]], [["t1", 60], ["t2", 30], ["t3", 45]], ["c", "b", "a"]));
    expect(names(s)).toEqual(["a", "c", "b"]);
    expect(s.data.tracks.map((t) => t.name)).toEqual(["t1", "t3", "t2"]);
    expect(s.data.albums.map((a) => a.artist)).toEqual(["a", "c", "b"]);
  });

  it("al juntar no se pierde lo que ya se veía", () => {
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
