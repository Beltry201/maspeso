# Import de extractos

**Estado: CERRADA** (Fase 4 — universo de cuentas + batch)

## Tesis

Acelerar captura con archivos del usuario (Excel, CSV, pantallazo, factura). **Nunca sync bancario.** El usuario confirma un brief antes de escribir el ledger. Soporta traer hasta 24 meses de golpe por instrumento.

Captura cotidiana vía alertas de correo: ver [email-intercept](./email-intercept.md). Los extractos pasan a rol de **auditoría / histórico** cuando el interceptor está activo.

## Universo (jerarquía)

| Entidad | Rol | Ejemplo |
|---------|-----|---------|
| `bank_account` | Relación con el banco (contenedor); solo banco + moneda | "Bancolombia", COP |
| `instrument` | Medio bajo esa cuenta: `debit` · `credit` · `wallet` | Tarjeta débito / TC |
| `import_batch` | Un extracto de un mes ligado al instrumento | `2025-07.xlsx` → `period_month` |
| `ledger_entry` | Movimiento categorizado (`in`/`out`), FK a instrumento y opcional a `subscription` | — |

Al crear cuenta se crean **Débito y Crédito automáticamente**; el usuario archiva el que no use. Desde la migración 009, `instrument.balance_minor` guarda el **saldo declarado** (nullable = desconocido): los instrumentos debit/wallet con saldo **alimentan la liquidez y el runway** de la Foto. `cashOnHand` de Profile queda como efectivo **fuera de banco** (residual). Ver [money-picture](money-picture.md).

## UX (modal, no chat)

1. **Universo** — lista de cuentas con chips Débito/Crédito; CTA "Nueva cuenta".
2. **Detalle de instrumento** — flujo neto (entra − sale), suscripciones vistas en la cuenta, historial de extractos (renombrar, abrir archivo con Touch ID / credencial del sistema, ver detalle del mes).
3. **Drop batch** — multi-file al instrumento activo; hint "hasta 24 meses".
4. **Cola** — análisis en serie (concurrencia 1); filas archivo → mes → semáforo; progreso `3/18`.
5. **Brief** — review por mes: totales, categorías, desmarcar movimientos.
6. **Confirmar este** · **Confirmar todos los listos** · reintentar fallidos.

Suscripciones detectadas se **fusionan a nivel de lote** (Netflix en 12 meses → una propuesta, monto más reciente).

## Archivo original

Al confirmar se guarda el documento en `AppData/statements/{instrumentId}/…` y `import_batch` lleva `display_name` (legible) + `stored_relpath`. Abrir el archivo pide biometría (Touch ID en Mac) o contraseña del sistema si está disponible.

## Dedupe

- `file_hash` (SHA-256): mismo archivo ya confirmado → fila "repetido", no se re-analiza el confirm.
- `(instrument_id, period_month)` confirmado: segundo import del mismo mes se **bloquea y avisa** (v1; reemplazar/fusionar post-v1).
- Intra-lote: dos archivos que resuelven al mismo mes → el segundo queda "repetido".

## Categorías v1

Ingresos: `salary`, `freelance`, `transfer_in`, `other_income`.  
Egresos: `housing`, `utilities`, `food`, `transport`, `subscriptions`, `debt_payment`, `entertainment`, `health`, `education`, `shopping`, `fees`, `transfer_out`, `other`.

## Decisiones cerradas

- Confirmación obligatoria (anti escritura ciega); "confirmar consolidado del año" **descartado** (pierde control por mes).
- Cola secuencial (no paralela): no saturar API/rate limits del modelo.
- PDF: texto embebido con pdfjs (legacy + stream manual por WebKit); escaneados → páginas como imagen.
- Suscripciones nuevas solo si el usuario las deja marcadas (editables: nombre, monto, ciclo).
- Categoría editable inline en el brief antes de confirmar.
- Crédito = extracto de TC como movimientos; **no** crea entidad `Debt` automáticamente (post-v1).
- Cashflow de extractos consolidado en USD en la foto.

## Aún abiertos

- Reemplazar/fusionar un mes ya confirmado.
- Convertir TC en `Debt` automáticamente.
- Backfill de archivos para extractos confirmados antes de guardar el original.
