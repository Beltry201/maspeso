/**
 * Aplica en orden los lotes que manda Rust por un Channel.
 * El comando puede resolver antes de que lleguen los últimos lotes (los grandes
 * viajan aparte), así que se espera a tener todo lo que Rust dijo haber revisado.
 */
export type BatchStream<T> = {
  push: (batch: T) => void;
  /** Espera a recibir `expected` correos revisados y a que se apliquen todos. */
  finish: (expected: number) => Promise<void>;
  /** Espera lo que ya llegó (p. ej. si la red se cayó a mitad). */
  settle: () => Promise<void>;
};

export function createBatchStream<T extends { scanned: number }>(
  apply: (batch: T) => Promise<void>,
  timeoutMs = 30_000,
): BatchStream<T> {
  let received = 0;
  let expected: number | null = null;
  let queue: Promise<void> = Promise.resolve();
  let signalComplete: () => void = () => undefined;
  const complete = new Promise<void>((resolve) => {
    signalComplete = resolve;
  });

  function check() {
    if (expected != null && received >= expected) signalComplete();
  }

  return {
    push(batch) {
      received += batch.scanned;
      // Si un lote falla, los siguientes no corren: el avance no se salta correos.
      queue = queue.then(() => apply(batch));
      queue.catch(() => undefined);
      check();
    },
    async finish(total) {
      expected = total;
      check();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("No llegaron todos los correos del sync.")),
          timeoutMs,
        );
      });
      try {
        await Promise.race([complete, timeout]);
      } finally {
        clearTimeout(timer);
      }
      await queue;
    },
    settle: () => queue,
  };
}
