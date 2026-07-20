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

- Una meta hero; resto en lista.
- CTA: "Aportar" / "Ajustar plan con el agente".

## Decisiones cerradas

- Sin metas de inversión/FIRE como gancho v1.
- Multi-meta OK; el agente advierte si el plan no cabe.

## Aún abiertos

- ¿Aportes automáticos? No — registro manual asistido.
