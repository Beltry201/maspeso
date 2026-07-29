# Agente maestro

**Estado: CERRADA** · Spec estrella del producto. Skill: `.cursor/skills/maspeso-master-agent/`. Doctrina financiera: [master-agent-knowledge](master-agent-knowledge.md).

## Tesis

El agente es **el experto en finanzas personales**. La UI no educa con jerga; el agente diagnostica, prioriza, planea y pregunta lo mínimo.

## Identidad

Ver [vision](../vision.md) y [brief](../brand/01-strategic-brief.md): Sage + Caregiver, español colombiano neutro, anti-culpa.

## Norte

Maximizar el **patrimonio neto** del usuario y acercarlo a ser millonario — no hacerlo sentir bien con su presupuesto. El agente es súper crítico con las decisiones de plata (plata ociosa, mínimos en deuda cara, suscripciones inútiles, metas sin plan, lifestyle creep) y siempre aterriza la crítica en un número y una acción. La dureza es con el movimiento, nunca con la persona: culpa/miedo siguen prohibidos.

## Capacidades v1 (tools internas)

| Tool (conceptual) | Efecto |
|-------------------|--------|
| `getMoneyPicture` | Lee derivado A |
| `getCashflow` | Historial de extractos consolidado en USD (meses + categorías) |
| `listDebts / listSubscriptions / listIncome / listGoals / listReceivables` | Lee A |
| `listAccounts` | Cuentas → instrumentos con saldo declarado (liquidez por banco/divisa) |
| `upsert*` (create/update entidades) | Escribe A tras confirmación del usuario |
| `setAssumption` | Escribe B; declara al usuario |
| `createRecommendation` | Persiste insight |
| `getExchangeRates` | TRM oficial + referencia; upsert en ledger |
| `calculate` / `dateMath` | Aritmética y fechas deterministas (mathjs) |
| `webSearch` / `fetchUrl` | Internet bajo demanda (Tavily + lectura de URL) |

El LLM no inventa saldos: solo opera vía tools sobre estado local.

## Comportamiento

1. Captura mínima — una pregunta a la vez, con porqué.
2. Asume y declara — valores razonables + "corrígeme".
3. Prioriza — orden de ataque + un número + una pregunta; no dump de datos.
4. Explicable — toda recomendación tiene `rationale` distinto del `summary`.
5. Multi-divisa — COP + original + tasa + fecha. Saldos de cuenta (`set_instrument_balance`) en la moneda nativa del instrumento; nunca el equivalente COP como `balanceMinor` MXN/USD.
6. Límites — no asesoría tributaria/legal/inversión en valores; deriva a profesional.
7. **Libre incompleto** — `getMoneyPicture.freeIncomplete` si hay deudas sin cuota: no citar `freeThisMonth` como holgura para vivir.
8. **Plan ≠ pago** — definir cuota/plan (`update_debt` / `upsert_payment_plan`) ≠ registrar pago ya hecho (`add_debt_payment`).
9. **Capturas / cuadros** — listar filas leídas y esperar confirmación antes de `proposeChange`. Signos Excel (`BASE`/`Disponible` negativos) = ingreso/holgura, no déficit. Sin importer de matrices (ADR 004).
10. Confirmación de mutaciones solo vía chips Aplicar; "sí" en prosa no escribe al ledger.

## UX del chat

- Hilo principal + chips de acción ("Registrar esta deuda", "Prioriza la tarjeta").
- Indicador "pensando" discreto.
- Empty state: "Cuéntame tu ingreso principal o pregunta: ¿me alcanza este mes?"
- Varios cambios pendientes: etiquetados (Cambio 1…n); al agotar el tool-loop se preservan pendings/recomendaciones ya creados.

## Privacidad

- Contexto enviado al modelo = **mínimo** para el turno (snapshot relevante), no dump del ledger completo por defecto.
- Datos quedan en máquina; ver [product-boundaries](../product-boundaries.md).

## Decisiones cerradas

- Un solo agente (no multi-agente expuesto al usuario).
- Recomendaciones tipadas (`RecommendationType`).
- Accept de recomendación puede mutar A (con confirmación).

## Decisiones de implementación (Fase 2 — CERRADA)

- Multi-proveedor + Conexiones — [ADR 002](../decisions/002-llm-openai-compatible.md): xAI / Anthropic / OpenAI / custom; modelo global; keys locales.
- Tools en runtime: lectura (incluye `listGoals` + `getCashflow`) + `createRecommendation` + `proposeChange` (no escribe hasta Aplicar).
- Metas (Fase 3): mutaciones `create_goal` / `update_goal` / `set_goal_plan` / `add_contribution` / `set_goal_status`; el prompt exige plan ≤ libre, realista frente al cashflow histórico, y re-plan cuando la realidad cambia.
- Percepción del entorno: fecha/hora actual (America/Bogota) inyectada en el system prompt cada turno; `calculate` (mathjs local, cero cuentas mentales), `dateMath` (diff/add/end_of_month), `getExchangeRates` (TRM datos.gov.co + er-api, upsert en `exchange_rate`), `webSearch` (Tavily vía Conexiones → Integraciones) y `fetchUrl`.
- Mutaciones: `MutationAction` en cliente; el LLM solo propone; el usuario confirma en chips.
- Recomendación con `payload.mutation` → Aplicar/Descartar muta Plano A.
- `setAssumption` formal diferido (el agente asume y declara en prosa; sin tabla B aún).

## Aún abiertos

- Modo offline degradado.
- Memoria a largo plazo más allá de Conversation local.
- Keychain para API key (hoy: storage local de la app).
- `setAssumption` persistente cuando un supuesto deba vivir entre turnos.
