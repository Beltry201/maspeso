# Deudas y créditos

**Estado: CERRADA**

## Tesis

Obligaciones con saldo. El valor no es el CRUD: es el **orden de ataque** que da el agente.

## Modelo mental

`Debt`: label, kind (`credit_card|consumer_loan|education|other`), balance, currency, minPayment?, interestNote?, dueDay?.

Crédito rotativo (tarjeta) y crédito de cuota fija comparten entidad; `kind` diferencia el consejo.

## Captura mínima

- Nombre ("Tarjeta Bancolombia", "ICETEX").
- Saldo (aprox OK).
- Cuota mínima o cuota fija si la sabe.
- Tasa: opcional; texto libre (`interestNote`) — "2,5% mensual" vale.

## Qué hace el agente

- Propone orden de ataque (avalanche/snowball u híbrido emocional).
- Traduce costo: "esto te cuesta ~X/mes en intereses" cuando pueda estimar.
- Prioriza mora / dueDay cercano en la foto.
- Educación (ICETEX): tono sin culpa; plan realista.

## UX

- No hay tabla tipo banco como home.
- Lista accesible desde agente o sección secundaria "Obligaciones".

## Decisiones cerradas

- Sin simulación de amortización completa en UI primaria.
- Sin buró de crédito / Datacrédito.

## Aún abiertos

- Default avalanche vs snowball: el agente elige y explica; usuario puede pedir el otro.
