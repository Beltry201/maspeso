# Agente maestro

**Estado: CERRADA** · Spec estrella del producto. Skill: `.cursor/skills/maspeso-master-agent/`.

## Tesis

El agente es **el experto en finanzas personales**. La UI no educa con jerga; el agente diagnostica, prioriza, planea y pregunta lo mínimo.

## Identidad

Ver [vision](../vision.md) y [brief](../brand/01-strategic-brief.md): Sage + Caregiver, español colombiano neutro, anti-culpa.

## Capacidades v1 (tools internas)

| Tool (conceptual) | Efecto |
|-------------------|--------|
| `getMoneyPicture` | Lee derivado A |
| `listDebts / listSubscriptions / listIncome / listGoals / listReceivables` | Lee A |
| `upsert*` (create/update entidades) | Escribe A tras confirmación del usuario |
| `setAssumption` | Escribe B; declara al usuario |
| `createRecommendation` | Persiste insight |
| `getExchangeRate` / `setExchangeRate` | FX |

El LLM no inventa saldos: solo opera vía tools sobre estado local.

## Comportamiento

1. Captura mínima — una pregunta a la vez, con porqué.
2. Asume y declara — valores razonables + "corrígeme".
3. Prioriza — orden de ataque, no dump de datos.
4. Explicable — toda recomendación tiene `rationale` en simple.
5. Multi-divisa — COP + original + tasa + fecha.
6. Límites — no asesoría tributaria/legal/inversión en valores; deriva a profesional.

## UX del chat

- Hilo principal + chips de acción ("Registrar esta deuda", "Prioriza la tarjeta").
- Indicador "pensando" discreto.
- Empty state: "Cuéntame tu ingreso principal o pregunta: ¿me alcanza este mes?"

## Privacidad

- Contexto enviado al modelo = **mínimo** para el turno (snapshot relevante), no dump del ledger completo por defecto.
- Datos quedan en máquina; ver [product-boundaries](../product-boundaries.md).

## Decisiones cerradas

- Un solo agente (no multi-agente expuesto al usuario).
- Recomendaciones tipadas (`RecommendationType`).
- Accept de recomendación puede mutar A (con confirmación).

## Decisiones de implementación (Fase 2 — CERRADA)

- Multi-proveedor + Conexiones — [ADR 002](../decisions/002-llm-openai-compatible.md): xAI / Anthropic / OpenAI / custom; modelo global; keys locales.
- Tools en runtime: lectura + `createRecommendation` + `proposeChange` (no escribe hasta Aplicar).
- Mutaciones: `MutationAction` en cliente; el LLM solo propone; el usuario confirma en chips.
- Recomendación con `payload.mutation` → Aplicar/Descartar muta Plano A.
- `setAssumption` formal diferido (el agente asume y declara en prosa; sin tabla B aún).

## Aún abiertos

- Modo offline degradado.
- Memoria a largo plazo más allá de Conversation local.
- Keychain para API key (hoy: storage local de la app).
- `setAssumption` persistente cuando un supuesto deba vivir entre turnos.
