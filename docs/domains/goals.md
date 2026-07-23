# Metas

**Estado: CERRADA**

## Tesis

Un destino concreto en lenguaje natural: "México en junio con 8M COP", "fondo de 3 meses", "cerrar tarjeta".

## Modelo mental

`Goal` + `GoalContribution[]`. Progreso = suma aportes / target (en moneda de la meta; UI muestra también COP si aplica).

## Captura mínima

- Qué quieres.
- Cuánto (o el agente estima).
- Para cuándo (opcional).

## Qué hace el agente

- Traduce deseo → target + plan de aportes compatibles con `freeThisPeriod`.
- Re-plan si cambian deudas o ingresos.
- Celebra aportes reales, no opens de app.

## UX

- La Foto lista **todas** las metas activas, compactas (progreso + plan); click lleva a Metas.
- Metas es el sitio de trabajo profundo: "Aportar" / "Ajustar plan con el agente" viven ahí.

## Decisiones cerradas

- Sin metas de inversión/FIRE como gancho v1.
- Multi-meta OK; el agente advierte si el plan no cabe.

## Decisiones de implementación (Fase 3 — CERRADA)

- Alta de meta **solo vía agente** (NL + `proposeChange` + Aplicar); chip "Nueva meta" siembra el chat. Sin formulario.
- Plan = `plan_monthly_minor` en `goal` (migración `004`); se escribe solo al Aplicar `set_goal_plan`.
- Mutaciones: `create_goal` / `update_goal` / `set_goal_plan` / `add_contribution` / `set_goal_status`; resolución por id o título.
- Aportar desde la foto escribe `goal_contribution` directo (sin LLM); al llegar al target la meta pasa a `completed`.
- La Foto lista **todas** las activas (orden: deadline más cercana primero; sin deadline al final, más recientes primero). Vista **Metas** las trabaja a fondo con Aportar / Ajustar plan cada una. Los deadlines aparecen como hitos en el calendario anual de la Foto.
- Multi-meta: `create_goal` siempre crea; `update_goal` no se resuelve por hint del chat (evita pisar una meta al pedir otra).
- Re-plan: sin job en background; el agente recalcula cuando lo libre cambia o el usuario pide ajustar; la suma de planes debe caber en lo libre.

## Decisiones de implementación (multi-divisa)

- `create_goal` / `update_goal` aceptan `currency` COP|USD|MXN; el agente cita TRM al proponer en moneda extranjera.

## Aún abiertos

- ¿Aportes automáticos? No — registro manual asistido.
