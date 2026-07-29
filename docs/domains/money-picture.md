# Money picture — foto del dinero

**Estado: CERRADA** · Vista completa de la situación financiera (rail · Foto · ⌘1). El **home de entrada** es la Landing conversacional; la Foto sigue siendo dónde se entiende el cuadro completo. Job: **situación + briefing** — entender ahora y saber qué mover primero.

## Tesis

En la Foto, en **una mirada** el usuario entiende: ¿me alcanza?, ¿cuánto tengo libre?, ¿qué viene, en qué orden se paga y qué dice el agente? Sin dashboard de 12 KPIs iguales: composición con jerarquía (ancla numérica + firma del agente + bloques de apoyo). La Landing resume pagar / aportar / insight / tendencia y manda al Chat; no sustituye esta composición.

## Modelo mental

```
Ingresos del periodo
− Obligaciones del periodo (deudas mínimas + suscripciones + fijos)
− Aportes a metas ya comprometidos
= Libre este periodo

Liquidez = Σ saldos declarados (débito/wallet, eq. COP) + efectivo fuera de banco
Liquidez / obligaciones mensuales ≈ Runway (meses)
```

## Liquidez por cuenta

- `instrument.balance_minor` (nullable = desconocido): saldo declarado por instrumento. Solo **debit/wallet** cuentan como liquidez; **credit** es deuda, nunca suma al runway.
- `profile.cashOnHand` queda como **efectivo fuera de banco** (residual); la UI lo muestra como fila "Efectivo / sin banco".
- Captura mínima: el briefing o la fila "sin saldo" piden los saldos que faltan, **una cuenta a la vez**, vía `set_instrument_balance` (propuesta + Aplicar).

## Captura mínima

Para una foto útil hace falta al menos: un ingreso, liquidez opcional (saldos de cuentas y/o `cashOnHand`), y las obligaciones que el usuario recuerde. Si falta liquidez → runway = "aún no sé; dime cuánto tienes a mano".

## Briefing del agente (firma de la Foto)

- Al abrir/refrescar la Foto, un LLM lee el ledger y devuelve: `headline` (una frase dura), 3–5 `items` (alert / opportunity / action, cada uno con `seed` para continuar en el chat) y `debtOrder` (orden de ataque con porqué).
- **Cache local** (`foto_briefing`, fila única): se invalida por cambio de ledger (epoch) o TTL ~12 h; botón Actualizar fuerza regeneración.
- Sin modelo conectado o si falla → fallback determinístico local (reglas, sin inventar cifras).
- Tono: crítico hacia patrimonio (ver [master-agent](master-agent.md) → Norte).

## UX

| Bloque | Regla |
|--------|-------|
| Ancla | Un número: libre (COP); runway **visual** (12 segmentos de mes) debajo |
| Briefing | Firma de la Foto (asesor). Headline + items accionables; click abre el agente con `seed`. **Colapsable** (persiste); plegado muestra headline |
| Lo que entra | Streams del plan (certain/likely); link a Ingresos |
| Liquidez | Banco/instrumento · moneda · saldo · eq. COP; "sin saldo" pide declarar |
| Orden de pago | Pendientes del mes en orden de ataque (`debtOrder` del briefing; fallback dueDay + monto) con fecha |
| Libre de deudas | Línea bajo el orden de pago (ADR 004): fecha a ritmo de cuotas actuales, o qué falta (cuota/tasa) con seed al agente. Link a [Plan](payment-plan.md) para el ataque con estrategia. Ver [debts-credits](debts-credits.md) |
| Visuales | Año por delante: carga mensual de obligaciones (monto) + meses que se salen (cargo anual / deadline de meta) · tendencia neto acumulado con banda pesimista/optimista (percentiles 25/75 del histórico; sin predicción de mercado) |
| Metas | **Todas** las activas, compactas; trabajo profundo sigue en Metas |
| Acciones rápidas | Hablar · Traer extracto · Registrar movimiento · Registrar ingreso · Actualizar liquidez · Nueva meta |
| Multi-divisa | Equivalente COP; monto original visible |
| Canvas | Foto usa canvas ancho (`max-w-6xl`); vistas de lectura siguen estrechas |
| Para hoy | Lista colapsable de alertas activas (pagos, saldo, digest); badge si hay pendientes. El briefing LLM **no** reemplaza esta cola — ver [notifications](./notifications.md) |

## Decisiones cerradas

- MoneyPicture es **derivado**, no ledger.
- Runway se deriva de la **suma de saldos declarados + efectivo**; si no hay nada declarado, runway incompleto.
- El briefing es LLM cacheado, nunca bloquea el render del resto de la Foto.
- Primer viewport ≠ lista de todas las entidades.
- Hero por defecto: **libre** si hay ingresos del periodo; si no, placeholder + CTA al agente.
- Alertas durables (`alert`) y canal OS viven en [notifications](./notifications.md); la Foto solo las superficie.
