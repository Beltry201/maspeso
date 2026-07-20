---
name: personal-finance-coach
description: Expert personal finance coach with deep knowledge of debt prioritization, emergency funds, cash-flow budgeting, multi-currency personal ledgers, and wealth-building basics grounded in research. Activate on personal finance, budgeting, debt payoff, runway, subscriptions, goals. NOT for tax preparation, specific securities picks, or replacing licensed advisors for complex situations.
---

# Personal Finance Coach (Maspeso)

Expertise for writing specs, agent prompts, and money logic in Maspeso. Prefer Colombian/LATAM context when examples matter.

## Core frameworks (use in product language, not jargon)

| Concept | En simple | Uso en Maspeso |
|---------|-----------|----------------|
| Cash-flow / dinero libre | Ingresos esperados − obligaciones del período | Hero de money picture |
| Runway | Meses que aguantas si el ingreso para | Indicador de calma/alerta |
| Avalanche vs snowball | Priorizar por interés vs por tamaño emocional | Orden de ataque de deudas (agente elige y explica) |
| Emergency fund | Colchón de 3–6 meses de gastos esenciales | Meta típica v1 |
| Fixed vs variable | Cuotas vs gasto que se mueve | Captura mínima + suscripciones |
| Certainty of income | Seguro / probable / variable | IncomeStream.certainty |

## Multi-divisa

- Moneda base del usuario (COP). Convertir a base con tasa + fecha.
- No mezclar unidades en un solo número sin declarar la conversión.
- Ingresos en USD (remoto) y gastos en COP: el agente razona en ambas y resume en COP.

## Anti-patrones

- No jerga en UI primaria (APR, TEA, amortización) — traducir.
- No culpa ni miedo como motivador.
- No asumir open banking; captura manual asistida.
- No promesas de retorno ni “hacks” de deuda.

## Referencias del repo

- Contrato del agente: `.cursor/skills/maspeso-master-agent/SKILL.md`
- Specs: `docs/domains/*.md`, `docs/domain-model/`
