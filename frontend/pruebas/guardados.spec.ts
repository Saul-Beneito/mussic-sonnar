import { apuntar, cambioDe, claveDe, olvidar, SIN_ID, suscribir } from "../src/lib/guardados";

const burial = claveDe("ARTIST", "Burial");
beforeEach(() => olvidar());

describe("guardados", () => {
  it("lo que se marca en una página se ve en las demás, aunque el nombre venga escrito distinto", () => {
    expect(cambioDe("favorites", burial)).toBeUndefined();
    apuntar("favorites", burial, "f1");
    expect(cambioDe("favorites", claveDe("ARTIST", " burial ", "Burial"))).toBe("f1");
    expect(cambioDe("tastes", burial)).toBeUndefined();
    apuntar("favorites", burial, null);
    expect(cambioDe("favorites", burial)).toBeNull();
  });

  it("el corazón de Explorar entra en gustos y en favoritos, y al quitarlo sale de los dos", () => {
    apuntar("likes", burial, "g1");
    expect(cambioDe("likes", burial)).toBe("g1");
    expect(cambioDe("tastes", burial)).toBe("g1");
    expect(cambioDe("favorites", burial)).toBe(SIN_ID);
    apuntar("likes", burial, null);
    expect(cambioDe("tastes", burial)).toBeNull();
    expect(cambioDe("favorites", burial)).toBeNull();
  });

  it("se puede olvidar una lista o todo, y avisa de cada cambio", () => {
    let avisos = 0;
    const parar = suscribir(() => avisos++);
    apuntar("likes", burial, "g1");
    olvidar("tastes");
    expect(cambioDe("tastes", burial)).toBeUndefined();
    expect(cambioDe("favorites", burial)).toBe(SIN_ID);
    olvidar();
    expect(cambioDe("favorites", burial)).toBeUndefined();
    parar();
    apuntar("favorites", burial, "f1");
    expect(avisos).toBe(3);
  });
});
