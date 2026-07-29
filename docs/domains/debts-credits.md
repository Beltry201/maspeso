# Deudas y créditos

**Estado: CERRADA**

## Tesis

Obligaciones con saldo. El valor no es el CRUD: es el **orden de ataque** que da el agente — y el historial de cuotas para saber cuánto va pagado.

## Modelo mental

`Debt`: label, kind (`credit_card|student|consumer|other`), balance, **originalBalance**, currency, minPayment?, interestNote?, dueDay?, paymentsCount, paidTotal.

`DebtPayment`: una cuota registrada (periodMonth YYYY-MM, amount opcional, paidAt, source = quick|agent|manual).

Crédito rotativo (tarjeta) y crédito de cuota fija comparten entidad; `kind` diferencia el consejo.

## Captura mínima

- Nombre ("Tarjeta Bancolombia", "ICETEX").
- Saldo actual (aprox OK).
- Saldo original (si ya llevaba cuotas; si no, = saldo actual).
- Cuota mínima o cuota fija si la sabe.
- Tasa: opcional; texto libre (`interestNote`) — "2,5% mensual" vale.
- Cuotas ya pagadas: el agente puede registrar N históricas (`add_past_installments`) o un pago concreto (`add_debt_payment`).

## Registro de pagos

| Acción | Qué hace |
|--------|----------|
| Botón "Marcar pagada" | `satisfied_month` + fila `debt_payment` (source=quick, `paid_at` = hoy real, monto = cuota mínima si hay) |
| "Pendiente" | Quita `satisfied_month` y borra solo el pago quick del mes |
| `add_debt_payment` | Registra cuota (pasada o actual); opcional `applyToBalance` baja el saldo |
| `add_past_installments` | N cuotas históricas sin monto ("ya pagué 5") |

El saldo **no** se recalcula solo desde la suma de pagos: el usuario/agente declara el saldo actual. El historial sirve para progreso y para que el agente sepa cuántas cuotas van.

La UI de Obligaciones muestra ciclo: "Pagada el X · próxima Y" o "Vence el X · en N días". Tarjetas muestran corte y pago desde el instrumento (`statement_close_day` / `payment_due_day`). El **Calendario** (rail ⌘5) proyecta el mes con bandas corte→pago.

## Qué hace el agente

- Propone orden de ataque (avalanche/snowball u híbrido emocional).
- Traduce costo: "esto te cuesta ~X/mes en intereses" cuando pueda estimar.
- Prioriza mora / dueDay cercano en la foto.
- Educación (ICETEX): tono sin culpa; plan realista.
- Usa `listDebts` (saldo + original + cuotas) y `listDebtPayments` para el detalle.

## UX

- No hay tabla tipo banco como home.
- Lista en **Obligaciones**: "Marcar pagada" → chip "Pagada el X" + acción secundaria "Pendiente" (no "Deshacer").
- Muestra cuotas pagadas, próxima fecha y saldo original cuando difiere del actual.
- Editor de deuda: campo **Cuotas ya pagadas** ajusta el historial (`setDebtPaymentsCount`) sin tocar el saldo.
- **Calendario**: vista del mes con vencimientos y ventanas corte→pago de tarjetas.

## Fecha "libre de deudas" (ADR 004, amarre 2)

- Derivación determinística en `src/lib/debt-free.ts`: cada deuda se proyecta **en su propia moneda** al ritmo de su cuota actual (mínima/fija); la fecha es el máximo. Sin FX ni estrategia — es "a este ritmo", no un plan.
- Tasa desde `interestNote` (texto libre): "2,5% mensual" · "28.75% anual/E.A." (→ efectiva mensual) · sin unidad: ≤5% se lee mensual, más alto anual · "sin interés"/"0%"/"0% mensual" → 0 · interés fijo de contrato: "interés fijo 22494 en 24 meses sobre 80000" → (I/P)/N.
- Tarjeta **transactor** (el usuario paga el total cada mes, "la deja en 0"): `interestNote` "paga el total cada mes" → la proyección la trata como liquidada con el próximo pago (1 mes), sin exigir cuota ni tasa (`paysInFull` en `debt-free.ts`).
- Instrumento crédito tiene `paymentStrategy` (`minimum` | `full` | `agent` | null): se captura al declarar la deuda (UI de cuentas o agente vía `set_instrument_balance`). `full` sincroniza la nota transactor a la deuda; `agent` = el agente propone el monto de pago cada mes anclado en lo libre.
- Cuota sin declarar **no se inventa**: en Obligaciones se muestra "sin cuota" y en la foto contribuye 0 (antes se estimaba 3% del saldo con piso $50.000 — eliminado).
- Si falta cuota o tasa → la línea dice **qué falta** en vez de inventar (seed al agente para capturarlo una deuda a la vez). Si una cuota no cubre sus intereses → estado "estancada".
- UI: una línea bajo "Para pagar este mes" en la Foto (`DebtFreeLine`) + link a **Plan**. Agente: `getDebtFreeProjection` lee el mismo número; nunca recalcula a mano.
- **Plan de pagos** (vista primaria): reparte lo libre con avalanche, modos vivo/fijo, countdown y curva. Spec: [payment-plan.md](./payment-plan.md). Tool `getPaymentPlan`.
- Al guardar `interestNote`, debe ser parseable (`hasUsableInterestNote`); si no, la mutación falla con el formato esperado.

## Decisiones cerradas

- Sin simulación de amortización completa en UI primaria (la fecha derivada no la contradice: es una línea, no un simulador).
- Sin buró de crédito / Datacrédito.
- Pagos son registro histórico; bajar saldo es explícito (`applyToBalance` o `update_debt`).
- Avalanche es el default del motor de Plan; el usuario puede fijar `priorityDebtIds` (prioridad de vida: estudios, etc.) que van antes. Snowball solo vía agente en chat.

## Aún abiertos

- Toggle avalanche/snowball en UI de Plan (fuera de v1).
