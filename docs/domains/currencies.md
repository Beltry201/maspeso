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

## Decisiones de implementación (percepción del agente)

- Fuente `reference` resuelta: tool `getExchangeRates` consulta **TRM oficial USD/COP** (Superfinanciera vía datos.gov.co, sin key) + USD/MXN de referencia (open.er-api.com); MXN/COP se cruza. Upsert en `exchange_rate` con `asOf` + `source`.
- La foto (MoneyPicture / obligaciones) consolida en **COP**; el cashflow de extractos (gráficas + `getCashflow`) consolida en **USD** para comparar bancos/divisas en un solo eje.
- La foto usa las tasas guardadas del ledger (fallback a defaults si nunca se consultó).
- El agente cita siempre tasa + fecha + fuente al convertir.

## Decisiones de implementación (entidades)

- Mutaciones `update_income` / `create_debt` / `create_subscription` / `create_goal` (y sus updates) aceptan `currency` COP|USD|MXN.
- Unidades: COP = pesos enteros; USD/MXN = centavos. El agente debe llamar `getExchangeRates` y citar TRM + equivalente COP al proponer.

## Aún abiertos

- UI de tasa FX editable a mano (hoy: TRM vía agente / `getExchangeRates`).
