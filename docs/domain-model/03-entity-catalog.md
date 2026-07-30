# Catálogo de entidades v1

Checklist para schema local. Atributos = mínimos; ampliar solo con requisito claro.

## Plano A — Verdad local

| Entidad | Attrs esenciales | Acciones | Relaciona con |
|---------|------------------|----------|---------------|
| **Profile** | baseCurrency=COP, timezone, displayName?, age?, activity?, profession?, intention?, agentTone? | create, update | todo |
| **IncomeStream** | label, amount, currency, frequency, certainty, nextDate? | create, update, archive | Profile |
| **Receivable** | label, amount, currency, dueDate?, status, counterparty? | create, markPaid, writeOff | Profile |
| **Debt** | label, kind, balance, currency, minPayment?, interestNote?, dueDay? | create, updateBalance, recordPayment, archive | Profile |
| **Subscription** | label, amount, currency, cycle, nextCharge?, active | create, pause, cancel, update | Profile |
| **Goal** | title, targetAmount, currency, deadline?, status | create, update, complete, pause | GoalContribution |
| **GoalContribution** | amount, currency, at, note? | add | Goal |
| **PaymentPlan** | mode (live\|fixed), lockedAt?, allocations JSON, goalId?, goalAmount?, anchors | upsert, clear | Debt, Goal |
| **ExchangeRate** | pair (USDCOP\|MXNCOP\|…), rate, asOf, source | upsert | Profile |
| **Investment** | label, kind (savings_pocket\|cdt; equity reservado), provider?, principal, currency, annualRateBp?, openedAt?, maturesAt?, autoRenew?, status | create, update, close | Profile, BankAccount? — ver [investments](../domains/investments.md) |

### Value objects (no tablas propias salvo necesidad)

`Money { amount, currency }`, `MoneyPicture` (calculado), `Period { start, end }`

### Enums v1

Ver [`02-finance-uml.md`](./02-finance-uml.md).

---

## Plano B — Agente

| Entidad | Attrs esenciales | Acciones | Notas |
|---------|------------------|----------|-------|
| **Conversation** | startedAt, title? | open, archive | Sesión de chat |
| **Message** | role, body, at, meta? | append | Append-only |
| **Recommendation** | type, summary, rationale, payload?, createdAt | create, dismiss, accept | `accept` puede disparar comando en A |
| **Assumption** | field, value, declaredToUser, recommendationId? | create, confirm, reject | Si confirma → escribe A |

---

## Explícitamente NO en v1 schema

| Entidad | Fase |
|---------|------|
| BankConnection, Transaction ledger completo | open banking nunca v1 |
| **EmailMailbox**, **EmailMessage**, **InterceptProposal** | interceptor local — ver [email-intercept](../domains/email-intercept.md) |
| Portfolio / posiciones de bolsa | diseñadas en [investments](../domains/investments.md); implementación diferida. `Investment` renta fija SÍ entra (Fase 5) |
| Household, SharedBudget | multi-usuario fuera |
| TaxProfile, Invoice | fuera |

---

## Captura mínima vs schema

El schema puede tener campos opcionales (`interestNote`, `dueDay`). El **onboarding** solo pide lo que el agente necesita para la primera foto:

1. Ingreso principal (monto + frecuencia + moneda)
2. 1–3 deudas grandes (saldo + cuota si la sabe)
3. Gasto fijo grande (arriendo) — puede ser Subscription o Assumption
4. Suscripciones que recuerde (Netflix, etc.) — o se dejan para después
5. Una meta opcional

Eso es la **captura mínima** (Acto 3 + meta opcional). El roadmap completo de primera apertura (persona, LLM, movimiento, graduación UX) vive en [`docs/ux/onboarding.md`](../ux/onboarding.md) — 6 actos.

Ver [`04-decisions-closed.md`](./04-decisions-closed.md).
