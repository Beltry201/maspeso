import { describe, expect, it } from "vitest";
import { createBatchStream } from "./batch-stream";

type Batch = { id: number; scanned: number };

describe("createBatchStream", () => {
  it("aplica en orden y espera los lotes que llegan tarde", async () => {
    const applied: number[] = [];
    const stream = createBatchStream<Batch>(async (b) => {
      await new Promise((r) => setTimeout(r, b.id === 1 ? 10 : 0));
      applied.push(b.id);
    });
    stream.push({ id: 1, scanned: 200 });
    setTimeout(() => stream.push({ id: 2, scanned: 50 }), 5);
    await stream.finish(250);
    expect(applied).toEqual([1, 2]);
  });

  it("termina de una si no había correos", async () => {
    await createBatchStream<Batch>(async () => undefined).finish(0);
  });

  it("si un lote falla no aplica los siguientes", async () => {
    const applied: number[] = [];
    const stream = createBatchStream<Batch>(async (b) => {
      if (b.id === 2) throw new Error("db");
      applied.push(b.id);
    });
    for (const id of [1, 2, 3]) stream.push({ id, scanned: 1 });
    await expect(stream.finish(3)).rejects.toThrow("db");
    expect(applied).toEqual([1]);
  });

  it("no se queda colgado si falta un lote", async () => {
    const stream = createBatchStream<Batch>(async () => undefined, 10);
    stream.push({ id: 1, scanned: 1 });
    await expect(stream.finish(2)).rejects.toThrow("No llegaron");
  });
});
