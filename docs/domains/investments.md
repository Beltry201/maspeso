# Inversiones

**Estado: EN CURSO (Fase 5)** · Renta fija implementable (cajitas + CDT); bolsa diseñada, diferida.

## Tesis

El usuario ya tiene (o va a tener) plata trabajando fuera de la cuenta corriente: cajitas remuneradas, CDTs, más adelante bolsa. Maspeso la registra con captura mínima y el **agente es el asesor**: cruza deuda + colchón + metas + cashflow antes de opinar, recomienda productos concretos con tasas verificadas en runtime, y planea qué hacer con cada vencimiento **antes** de que llegue.

El diferenciador: ningún banco te dice "no abras este CDT, tu tarjeta al 24% E.A. te cuesta más de lo que rinde". El agente sí, porque no vende producto propio.

## Frontera (redefinida en product-boundaries)

| Sí | No |
|----|----|
| Registrar cajitas, CDTs (y luego posiciones de bolsa) | Ejecutar órdenes, custodiar plata, sync con brokers |
| Recomendar productos concretos ("el CDT de X banco al Y% E.A.") con dato vigente verificado vía `webSearch` | Citar tasas de memoria o prometer retornos |
| Orientación educada declarando que no es asesoría regulada | Asesoría certificada ante la Superfinanciera |

## Modelo mental

`Investment` — una posición donde la plata rinde. Tres `kind`, naturaleza distinta:

| Kind | Qué es | Liquidez | Vencimiento | v1 |
|------|--------|----------|-------------|-----|
| `savings_pocket` | Cajita/bolsillo remunerado (Nu, Nequi, Lulo, Pibank…) | Inmediata → **suma a liquidez y runway** | No | **Sí** |
| `cdt` | Plata con candado a tasa pactada | No hasta vencer → **NO suma a liquidez**; es "plata con candado" | `matures_at` = **evento de asignación** (como la prima): el agente planea el destino antes de que llegue | **Sí** |
| `equity` | Posiciones de bolsa (ETF, acciones) vía trii/Hapi/eToro/GBM… | Días; valor de mercado variable | No | **Diferido** — reservado en el schema |

### Atributos (tabla `investment`, migración `025`)

| Campo | Notas |
|-------|-------|
| `label` | "Cajita metas Nu", "CDT Bancolombia 6 meses" |
| `kind` | `savings_pocket` \| `cdt` (\| `equity` reservado en el CHECK) |
| `provider` | Entidad (Nu, Nequi, Bancolombia…). Opcional |
| `principal_minor` + `currency` | Saldo/capital actual. COP enteros; USD/MXN centavos |
| `annual_rate_bp` | Tasa **E.A.** en basis points (12,5% = 1250). Null = no la sabe; el agente la pregunta o la busca. En cajitas es la tasa vigente declarada (el banco la mueve — `webSearch` para verificar) |
| `opened_at` / `matures_at` | `matures_at` solo CDT |
| `auto_renew` | CDT: renovación automática — trampa típica (renueva a tasa peor); el agente avisa antes del vencimiento |
| `bank_account_id` | Opcional: vincula al universo de cuentas (`006_bank_accounts`) si la cajita/CDT vive dentro de un banco ya registrado |
| `status` | `active` \| `closed` (+ `closed_at`) |

**Regla anti doble conteo:** el saldo declarado de un instrumento débito es la plata *a la vista*; las cajitas se registran aparte y suman a liquidez por su cuenta. Si el usuario declara el saldo del banco con cajitas incluidas, el agente lo detecta preguntando y corrige.

### Bolsa (diseño, sin implementar)

Posiciones manuales cuando entre: `ticker`/nombre, broker, unidades, costo promedio, valor actualizado a mano o vía `webSearch`. Sin cotizaciones en vivo ni APIs de mercado. La doctrina (indexación pasiva barata, evidencia contra el stock picking y el trading frecuente) ya vive en `master-agent-knowledge.md` para que el agente responda preguntas aunque el registro no exista.

## Captura mínima

- Qué es y dónde ("tengo una cajita en Nu con 2 palos").
- Cuánto hay.
- Tasa y vencimiento solo si los sabe — si no, el agente los busca o los pide después.

Alta **solo vía agente** (NL + `proposeChange` + Aplicar). Sin formulario.

## Qué hace el agente

1. **Jerarquía primero.** Antes de cualquier recomendación de inversión: ¿hay deuda cara? ¿colchón mínimo? Deuda al 24% E.A. le gana a cualquier CDT — con el número del usuario en pesos.
2. **Recomienda productos concretos** — solo con dato vigente: `webSearch` para tasas de CDT/cajitas del momento, cita tasa + fecha + fuente, y calcula el rendimiento en pesos DEL usuario (`calculate`), neto de retención.
3. **Vencimiento de CDT = evento de asignación.** Semanas antes: ¿renovar (a qué tasa real), mover a deuda, fondear meta? Nunca dejar que la renovación automática decida.
4. **Vigila la cajita.** La tasa de una cajita la baja el banco cuando quiere; si el usuario pregunta por su rendimiento, verificar la vigente antes de citarla.
5. **Declara el límite.** En recomendaciones concretas: orientación con datos verificados, no asesoría regulada; abrir/comprar es acto del usuario en su banco o broker.

## Money picture

- Cajitas → suman a `liquidity` (total, byCurrency) y por tanto al runway.
- CDTs → bloque aparte "plata con candado": total + próximo vencimiento.
- Ambos alimentan el briefing del agente (patrimonio que trabaja vs plata ociosa).

## UX

- La Foto muestra un bloque compacto **Inversiones**; el título navega a la vista Inversiones y cada fila siembra el chat con la revisión de esa posición.
- **Vista Inversiones** (`inversiones-view.tsx`): lente + lanzador, sin formularios. Dos números focales (rinde y es líquida vs con candado), bloque de **próximo vencimiento** con countdown y CTA "Decidir destino" (el evento de asignación es la firma del dominio), grupos Cajitas/CDTs con chip "renueva sola" cuando `auto_renew`.
- Alta y asesoría viven en el chat. Editar lo puntual: vía agente (`update_investment`).

## Tools y mutaciones

- Lectura: `listInvestments` (label, kind, provider, principal, tasa E.A., vencimiento, autoRenew).
- Mutaciones con Aplicar: `create_investment` · `update_investment` · `close_investment` (retiro/vencimiento; si la plata va a una meta o deuda, el agente encadena la mutación correspondiente).
- Resolución por id o nombre, como deudas/metas.

## Decisiones cerradas

- Renta fija primero; `equity` reservado en schema pero sin UI ni mutaciones.
- Tasa se guarda como E.A. en basis points; el agente traduce ("12,5% E.A. ≈ $X/mes sobre tu saldo").
- Números volátiles (tasas vigentes, retención, tope Fogafín) NUNCA horneados: `webSearch` en runtime.
- Multi-divisa: `currency` COP|USD|MXN como el resto de entidades.
- Notificación local del vencimiento de CDT → se integra al dominio de notificaciones (no bloquea).

## Aún abiertos

- ¿Historial de aportes/retiros por inversión (como `goal_contribution`)? No en v1: el saldo se actualiza por declaración.
- ¿Rendimiento acumulado calculado (cuánto ha ganado)? El agente lo estima con `calculate` cuando se lo piden; sin columna dedicada por ahora.
