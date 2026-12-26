/** `($1,$2),($3,$4)…` para insertar o filtrar varias filas en una consulta. */
export function valuesPlaceholders(rows: number, columns: number): string {
  return Array.from({ length: rows }, (_, r) => {
    const cols = Array.from(
      { length: columns },
      (_, c) => `$${r * columns + c + 1}`,
    );
    return `(${cols.join(",")})`;
  }).join(",");
}

/** Divide en tramos para no pasar el límite de parámetros de SQLite. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}
