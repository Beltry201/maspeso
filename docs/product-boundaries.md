# Límites del producto

Qué es y qué NO es Maspeso. Todo lo de la columna "NO es" se rechaza en diseño y en código; si aparece un requisito nuevo, se discute aquí primero.

## Qué es

| Es | Implicación |
|----|-------------|
| App de escritorio **personal** | Un usuario, sus finanzas, su máquina. Sin cuentas compartidas ni "modo pareja" |
| **Local-first** | La verdad del dinero vive en la máquina del usuario (ver [ADR 001](decisions/001-local-first-desktop.md)). El agente lee estado local |
| Asesor experto vía **agente IA** | El expertise está en el agente, no en formularios ni en el usuario |
| Registro **manual asistido** | El agente ayuda a capturar ("¿cuánto te llega libre al mes?"), no hay sync bancario |
| Captura por **email local** | Alertas transaccionales del banco en una carpeta IMAP que el usuario filtra; parseo en la máquina ([email-intercept](domains/email-intercept.md)). No es open banking |
| **Notificaciones locales** | Avisos en el Notification Center del Mac (pagos, movimientos, saldo); agenda schedule-on-write. Sin push cloud ([notifications](domains/notifications.md) · [ADR 006](decisions/006-local-notifications.md)) |
| Multi-divisa **COP + USD + MXN** | Consolidación en COP; monedas extranjeras de primera clase, no un hack |
| **Orientación de inversión** vía agente | El usuario registra sus inversiones (cajitas, CDTs; bolsa después) y el agente orienta con productos concretos — cruzando SU situación (deuda, colchón, metas) y verificando tasas vigentes con `webSearch`. Declara que no es asesor regulado ([investments](domains/investments.md)) |

## Qué NO es (explícito)

| NO es | Por qué |
|-------|---------|
| Open banking / sync bancario | Fricción regulatoria y de confianza; el valor v1 no lo necesita |
| Plataforma de trading / broker | No ejecuta órdenes, no custodia plata, no sincroniza con brokers ni comisionistas. El agente orienta y recomienda productos (verificados en runtime); comprar es siempre acto del usuario en su banco/broker |
| Asesoría de inversión regulada | El agente lo declara al recomendar: orientación educada con datos verificados, no asesoría certificada ante la Superfinanciera. Sin promesas de retorno |
| Asesoría tributaria formal | El agente orienta en general y deriva a profesional |
| App de hogar / multi-usuario | Personal por diseño; compartir finanzas cambia el modelo entero |
| Contabilidad / facturación freelance | "Por cobrar" es dinero esperado personal, no un módulo de invoicing |
| Mega-formulario financiero | Filosofía central: captura mínima, el agente pregunta lo que falta |
| SaaS con backend de datos financieros | Local-first. La única salida de datos es la llamada de inferencia del agente, minimizada |
| Push remoto (APNs/FCM) de alertas financieras | Las notificaciones son locales en la máquina; no hay servidor de push ([ADR 006](decisions/006-local-notifications.md)) |

## Privacidad (default de producto)

- Datos financieros en disco local del usuario; sin telemetría de montos.
- La llamada al LLM envía el **mínimo contexto necesario** para la pregunta en curso, no el ledger completo por defecto.
- Exportar/borrar todo: siempre disponible, sin fricción.
- **Beta (círculo cerrado):** behavior analytics **local** (sesiones, clics, orden de features) en SQLite, exportable a JSON. Sin montos ni texto de chat. Ver [ADR 003](decisions/003-beta-behavior-analytics-local.md).

## Regla de oro

Si una feature requiere que el usuario entienda un término financiero para usarla, la feature está mal diseñada: o la traduce el agente, o no entra.
