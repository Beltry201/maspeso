# ADR 005: Interceptor de movimientos vía email

## Estado

Aceptado

## Contexto

Fase 4 cerró la captura por **extractos** (CSV/XLSX/PDF con brief mensual). Sigue habiendo fricción: exportar archivos y confirmar lotes. Las alertas transaccionales de bancos colombianos (Bancolombia, Nequi, Davivienda, etc.) ya llegan al correo del usuario.

Se busca un **interceptor local** que alimente solo la contabilidad real (`ledger_entry` / Movimiento), sin open banking ni credenciales bancarias en la nube.

Restricciones de producto que se mantienen:

- Local-first ([ADR 001](./001-local-first-desktop.md)).
- No open banking ([product-boundaries](../product-boundaries.md)).
- Confirmación antes de escribir ciega (heredado de [imports](../domains/imports.md)); el interceptor puede **auto-confirmar** bajo reglas explícitas del usuario.
- El plan (ingresos, obligaciones) sigue separado del real ([income](../domains/income.md), [ADR 004](./004-excel-como-ancla.md)).

Nota: [subscriptions](../domains/subscriptions.md) decía "no scrapers de email en v1" en el sentido de **detectar suscripciones por correo comercial**; este ADR cubre **alertas bancarias transaccionales**, dominio distinto.

## Decisión

| Tema | Elección |
|------|----------|
| Fuente | IMAP del usuario (contraseña de app en Keychain) |
| Setup | Una vez: correo + contraseña de app → sync automática |
| Dev only | `.eml` en `fixtures/email/` para calibrar parsers |
| Qué se parsea | Solo plantillas de **alertas de movimiento** bancarias (compra, retiro, transferencia, abono) |
| Qué NO se parsea | Newsletters, extractos adjuntos, promos, recibos de terceros sin monto/fecha claros |
| Destino | `ledger_entry` vía **bandeja de propuestas** (`intercept_proposal`) |
| Credenciales | IMAP en **Keychain del sistema**; nunca SQLite en claro |
| Dedupe | `Message-ID` + huella de movimiento; reconciliación posterior con extractos mensuales |
| Bancos v1 piloto | **Bancolombia** + **Nequi** (plantillas determinísticas primero) |
| LLM | Fallback opcional solo si plantilla desconocida; no en el camino feliz |
| UI | Bandeja en Movimiento + setup en Ajustes → Conexiones; no modal por cada mail |
| Agente | Lee Movimiento ya confirmado; puede mencionar pendientes en briefing |

## Consecuencias

- Nueva migración SQLite: `email_mailbox`, `email_message`, `intercept_proposal`, columnas de procedencia en `ledger_entry`.
- Comando Tauri (Rust): poll IMAP idle / periódico sobre carpeta filtrada.
- Spec de dominio: [`docs/domains/email-intercept.md`](../domains/email-intercept.md).
- Los imports mensuales pasan a rol de **auditoría / cierre**, no de captura primaria.
- `subscriptions.md` se aclara: sigue sin scraper de correos comerciales; las suscripciones nuevas desde email solo si el usuario confirma la propuesta marcada como recurrente.

## No decide

- Proveedor de correo obligatorio (Gmail, iCloud, Outlook — todos vía IMAP).
- Auto-confirmación global por defecto (opt-in por regla).
- Parser de SMS / notificaciones push.
- Reemplazo de extractos mensuales (siguen disponibles).
- Canal OS / agenda de recordatorios — ver [ADR 006](./006-local-notifications.md).

## Orden de implementación sugerido

1. Schema + bandeja + confirm manual de propuesta → `ledger_entry`.
2. IMAP + Keychain + sync automática al abrir y cada 5 min.
3. Plantillas Bancolombia + Nequi.
4. Reglas de auto-confirmación + dedupe fuerte contra import batch.
5. Davivienda / otros bancos bajo demanda.
