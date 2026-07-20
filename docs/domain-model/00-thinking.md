# Cómo pensar los modelos (encarrilado)

No empieces por tablas sueltas ni por pantallas. Empieza por **preguntas de negocio** y recién después por entidades.

## 1. Dos planos que no se mezclan

| Plano | Pregunta que responde | Persistencia | Dueño |
|-------|----------------------|--------------|-------|
| **A — Verdad local** | ¿Qué es verdad ahora sobre mi dinero? (ingresos, deudas, suscripciones, metas, saldos declarados) | DB local (SQLite u equiv.) | App desktop |
| **B — Insights del agente** | ¿Qué recomienda, qué priorizó, qué asumió? | Conversaciones + snapshots de recomendación (locales) | Agente (lee A; escribe B) |

**Regla:** un insight del agente **nunca** es la fuente de verdad de un saldo. Si el agente "asume arriendo el día 1", eso vive en B (o como hipótesis editable), no sustituye el registro en A.

## 2. Orden de modelado

```
1. Identidad local     Profile (moneda base, timezone)
2. Dinero posicionado  Account / CashPosition (opcional v1)
3. Ingresos            IncomeStream (salario, variable)
4. Por cobrar          Receivable
5. Obligaciones        Debt / Credit + Subscription / Service
6. Metas               Goal + aportes
7. FX                  ExchangeRate (manual o referencia)
8. Foto derivada       MoneyPicture (cálculo, puede no persistir)
9. Agente              Conversation + Recommendation + Assumption
```

Si saltas a (9) sin (3)–(5), el agente alucina prioridades.

## 3. Agregados (límites de consistencia)

| Agregado raíz | Contiene | Invariantes |
|---------------|----------|-------------|
| **Profile** | monedaBase=COP, locale | Una sola moneda base |
| **IncomeStream** | monto, moneda, frecuencia, certeza | monto > 0; moneda ∈ {COP,USD,MXN} |
| **Debt** | saldo, cuota?, tasa?, moneda, prioridad? | saldo ≥ 0 |
| **Subscription** | monto, ciclo, moneda, activa | activa ∈ bool |
| **Receivable** | monto, moneda, dueDate?, status | status ∈ open/paid/written_off |
| **Goal** | target, moneda, deadline?, aportes[] | target > 0; progreso ≤ target (o permitir overflow marcado) |
| **Conversation** | messages[] | append-only mensajes |
| **Recommendation** | type, payload, basedOnSnapshot | referencia a estado A en el momento |

## 4. Acciones = verbos

Ejemplo Debt:

- Comandos: `create`, `updateBalance`, `recordPayment`, `archive`
- Queries: `listActive`, `orderByAttack` (puede ser lógica del agente, no solo DB)

MoneyPicture:

- Query pura: `compute(now)` → libre, runway, próximas obligaciones — **derivado**, no tabla obligatoria.

## 5. v1 vs dormido

| Incluir en schema v1 | Solo documentar |
|----------------------|-----------------|
| Profile, IncomeStream, Debt, Subscription, Receivable, Goal, GoalContribution | Account bancaria detallada multi-banco |
| ExchangeRate (manual) | Feed FX automático / open banking |
| Conversation, Message, Recommendation, Assumption | Inversión, impuestos, multi-usuario |
| MoneyPicture como vista/cálculo | Ledger de transacciones completo |

## 6. Checklist de cierre

- [x] Moneda base COP; USD/MXN de primera clase
- [x] Captura mínima ≠ schema completo (schema puede tener opcionales)
- [x] Insights del agente separados de la verdad
- [x] Money picture derivado
- [x] Sin open banking en v1

**Cerrado:** [04-decisions-closed.md](./04-decisions-closed.md).
