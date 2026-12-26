import { describe, expect, it } from "vitest";
import { coalesce, singleFlight } from "./single-flight";

const tick = () => new Promise<void>((r) => setTimeout(r, 1));

describe("singleFlight", () => {
  it("comparte la corrida en curso y luego permite otra", async () => {
    let runs = 0;
    const go = singleFlight(async () => {
      runs += 1;
      await tick();
      return runs;
    });
    expect(await Promise.all([go(), go(), go()])).toEqual([1, 1, 1]);
    expect(await go()).toBe(2);
  });

  it("se libera después de un error", async () => {
    let runs = 0;
    const go = singleFlight(async () => {
      runs += 1;
      if (runs === 1) throw new Error("x");
      return runs;
    });
    await expect(go()).rejects.toThrow("x");
    expect(await go()).toBe(2);
  });
});

describe("coalesce", () => {
  it("colapsa una ráfaga en la corrida actual más una final", async () => {
    let runs = 0;
    const go = coalesce(async () => {
      runs += 1;
      await tick();
    });
    await Promise.all([go(), go(), go(), go()]);
    expect(runs).toBe(2);
  });

  it("quien llama a mitad ve datos posteriores a su llamada", async () => {
    let value = 0;
    let seen = -1;
    const go = coalesce(async () => {
      const read = value;
      await tick();
      seen = read;
    });
    const first = go();
    value = 7;
    await go();
    await first;
    expect(seen).toBe(7);
  });

  it("un error no bloquea la corrida siguiente", async () => {
    let runs = 0;
    const go = coalesce(async () => {
      runs += 1;
      await tick();
      if (runs === 1) throw new Error("x");
    });
    const first = go();
    const second = go();
    await expect(first).rejects.toThrow("x");
    await second;
    expect(runs).toBe(2);
  });
});
