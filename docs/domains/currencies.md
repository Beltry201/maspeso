# Multi-divisa (COP / USD / MXN)

**Estado: CERRADA**

## Tesis

Monedas extranjeras de primera clase; **consolidación siempre en COP** con monto original visible.

## Modelo mental

- `Profile.baseCurrency = COP` (fijo v1).
- Toda entidad monetaria lleva `currency`.
- `ExchangeRate { pair, rate, asOf, source }` — pairs relevantes: USDCOP, MXNCOP (y cruzados si hace falta vía COP).

## Captura mínima

- Al crear ingreso/deuda/meta en USD/MXN, pedir o reusar última tasa.
- Agente: "Usaré 1 USD = X COP (fecha). ¿La actualizamos?"

## Qué hace el agente

- Nunca mezcla sin etiquetar.
- Explica impacto de convertir vs guardar en divisa (sin predecir mercado).
- MoneyPicture.byCurrency + total COP.

## Decisiones cerradas

- Solo COP, USD, MXN en v1.
- Sin feed FX obligatorio; manual/reference OK.
- No "modo viajero" separado.

## Aún abiertos

- Fuente `reference` (API) en Fase 4; v1 puede ser solo manual.
