# Plan de pagos

**Estado: CERRADA** · Vista primaria del rail. Job: **¿cuánto pago a cada cosa este mes y cuándo quedo libre de deudas?**

## Tesis

La fecha “a este ritmo” de la Foto ([debts-credits](./debts-credits.md), ADR 004 amarre 2) es el baseline de cuotas mínimas. El **Plan** reparte lo libre con estrategia (avalanche), proyecta la fecha *con* ese ataque, y deja que el usuario elija si el plan **fluctúa** o se **fija**.

## Modelo mental

```
Ganas          $X / mes
Pagas          $a → deuda A · $b → B · $c → C   (orden + prioridad)
Quedas libre   en N meses (fecha)
Para vivir     $Y · (opcional: $z → meta K)
```

```
Ingresos del periodo
− Obligaciones (mínimas + suscripciones)
− Aportes a metas ya comprometidos (planMonthly)
= Libre
− Reserva para vivir (default 50%; o livingBufferCop fijado)
= Budget de ataque (abonos extra)
(+ slice a meta solo del slack del ataque)
```

**Importante:** `getMoneyPicture.freeThisMonth` es lo libre *antes* del plan (solo cuotas mínimas). Tras el plan, lo que queda para comida/transporte/salidas es `leftoverCop` / `livingBufferCop` — no el free de la Foto.

## Dos modos (sticky)

| Modo | Comportamiento |
|------|----------------|
| **Vivo** (`live`) | Recalcula en cada apertura / cambio de ledger |
| **Fijo** (`fixed`) | Congela montos mensuales por deuda (+ slice meta) al aceptar |

- Primera visita sin modo: elegir Vivo o Fijo (dos opciones, sin wizard).
- Cambiar siempre permitido: Vivo→Fijo = snapshot; Fijo→Vivo = descarta y recalcula.
- En Fijo, si hay deuda nueva o faltan datos: banner “Hay datos nuevos — recalcular” (no auto-rompe).

Persistencia: tabla `payment_plan` (fila única id=1): `mode`, `locked_at`, allocations JSON, `goal_id` / `goal_amount_minor`, anclas de ingreso/libre.

## Ancla híbrida

| Capa | Fuente | Rol |
|------|--------|-----|
| **Motor** | Money picture (ingresos − obligaciones − metas comprometidas) | Estable; no baila con un café |
| **Contexto** | Extractos del mes vs plan | Una línea de desviación; **no** mueve la curva debt-free |

## Algoritmo (determinístico)

Default **avalanche**, con **prioridad del usuario** opcional:

0. Si hay `priorityDebtIds`, esas deudas reciben el extra primero (estudios, familia, etc.).
1. Cubrir mínimos (o saldo completo si transactor / `paymentStrategy=full`).
2. Ordenar el resto por tasa mensual (`parseMonthlyRate`); sin tasa → al final; 0% / sin interés → después de las que cobran.
3. Extra (solo `attackBudget`) → a la primera del orden hasta liquidarla; sobrante a la siguiente.
4. Si sobra del budget de ataque: proponer slice a la meta hero (recomendación, no auto-aporte).
5. Proyectar → `debtFreeMonth`, curva de saldo, meses ganados vs ritmo mínimo.

Código: `src/lib/payment-plan.ts`. Agente: `getPaymentPlan` + `upsert_payment_plan` (`priorityDebtIds`, `paymentOverrides`, `livingBufferCop`).

## UX

- Rail: **Plan** (atajo ⌘4). Obligaciones / Ingresos siguen secundarias (atajos ⌘5 / ⌘6).
- Hero: countdown / fecha. Stack tipográfico Ganas → Paga → Queda. Una curva. Seeds al agente.
- Sin matriz de amortización, sin jerga, sin stat strips.

## Relación con otras vistas

| Vista | Relación |
|-------|----------|
| Foto | Línea “a este ritmo” + link “Ver plan” |
| Obligaciones | Marcar pagado / CRUD; no es el plan |
| Metas | Slice recomendado; aporte real sigue en Metas |
| Movimiento | Solo contexto híbrido del mes |
| Alertas ([notifications](./notifications.md)) | Con modo vivo/fijo, `payment_due` y el digest usan **el monto del plan** (no solo el mínimo). Mutar el plan rematerializa la agenda. `plan_needs_recalc` (beyond) avisa in-app si el fijo quedó desfasado |

## Decisiones cerradas

- Modo elegible por el usuario; sticky hasta que cambie.
- Avalanche por defecto; prioridad manual del usuario va antes.
- Extractos no mueven la proyección.
- Sin historial de versiones de plan en v1.
- Avisos de pago alineados al plan cuando hay modo (contrato con [notifications](./notifications.md) / [ADR 006](../decisions/006-local-notifications.md)).

## Aún abiertos

- Toggle avalanche/snowball en UI (fuera de v1).
