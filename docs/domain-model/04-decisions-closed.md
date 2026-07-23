# Decisiones cerradas — dominio

**Estado: CERRADA**

## Floor de producto

| Decisión | Elección | Por qué |
|----------|----------|---------|
| Moneda base | **COP** | Mercado ancla Colombia |
| Monedas soportadas | **COP, USD, MXN** | Ingresos remotos / LATAM; no lista abierta en v1 |
| FX | Tasa **manual o de referencia** con `asOf` + `source` | Sin feed en vivo obligatorio; transparencia |
| Consolidación | Totales y MoneyPicture siempre muestran **equivalente COP** + monto original | Evita "me siento rico en USD" |
| Verdad vs agente | Planos A/B separados | Auditoría y confianza |
| MoneyPicture | **Derivado** (puede cachearse) | No segunda fuente de verdad |
| Onboarding | Captura mínima conversacional (ver catálogo) | Anti-mega-form |
| Deuda educativa | `DebtKind.education` | Narrativa real CO; sin módulo ICETEX especial |
| Intereses | `interestNote` texto libre opcional | Usuario no sabe TEA; agente puede estimar después |
| Liquidez / runway | **Saldos por instrumento** (`instrument.balance_minor`, debit/wallet) + `cashOnHand` como efectivo residual; runway = suma eq. COP / obligaciones mensuales | Si no hay nada declarado, runway marcado incompleto |
| Cuentas múltiples | **Entran por imports** (Fase 4): `bank_account` → `instrument` (débito/crédito/wallet) anclan extractos y, con saldo declarado, **sí alimentan liquidez/runway**; **no** open banking | Ver [imports](../domains/imports.md) |
| Briefing de la Foto | LLM al abrir/refrescar con cache local (`foto_briefing`, epoch + TTL); fallback determinístico sin modelo | Ver [money-picture](../domains/money-picture.md) |

## Aún abiertos (no bloquean schema)

| Tema | Nota |
|------|------|
| Orden de ataque deudas: avalanche vs snowball | Lógica del agente; usuario puede preferir; no enum de schema |
| Persistencia de MoneyPicture | Cache OK; invalidar al mutar A |
| Cifrado en reposo del SQLite | ADR / Fase 0 scaffold |

## Criterio "listo para schema"

- [x] UML A/B revisado
- [x] Entidades v1 aprobadas
- [x] COP/USD/MXN + FX con fecha
- [x] Captura mínima definida
- [x] Fuera de v1 listado

Siguiente: Fase 0 scaffold según [ADR 001](../decisions/001-local-first-desktop.md).
