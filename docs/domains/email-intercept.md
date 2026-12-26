# Interceptor de movimientos por email

**Estado: EN CURSO** (IMAP automático + parsers Bancolombia/Nequi/Ontop)

## Tesis

Capturar **movimientos reales** desde alertas transaccionales del banco en el correo del usuario. El usuario conecta **una vez** (correo + contraseña de app); Maspeso accede por IMAP, revisa sola y propone movimientos. Sin archivos, sin reglas en Mail, sin open banking.

## Modelo mental

```
Alerta bancaria (email)
  → email_message (dedupe por Message-ID)
  → intercept_proposal (pendiente | auto | confirmada | descartada | duplicada)
  → ledger_entry (contabilidad real)
```

Paralelo a imports:

| | Import (extracto) | Email intercept |
|--|-------------------|-----------------|
| Granularidad | Lote mensual | Transacción a transacción |
| Fuente | Archivo usuario | Alerta IMAP |
| Confirmación | Brief por mes | Bandeja + reglas auto |
| `batch_id` | Sí (`import_batch`) | No (`NULL`) |
| Rol | Auditoría / histórico | Captura cotidiana |

El **plan** (ingresos, obligaciones) no se escribe desde email; el agente contrasta plan vs real ([ADR 004](../decisions/004-excel-como-ancla.md)).

## Setup del usuario (una vez)

1. **Ajustes → Conexiones → Conectar correo** — tu dirección + contraseña de app (Gmail/iCloud/Outlook).
2. Opcional: vincular a un instrumento bancario (Bancolombia débito, Nequi, etc.).
3. Listo — Maspeso sincroniza al abrir y cada ~5 min mientras la app está abierta.

Copy en UI: *"Tu correo no sale de tu Mac. La contraseña vive en el llavero del sistema."*

**No** pedimos reglas en Mail.app ni archivos `.eml`.

## Entidades (schema propuesto)

### `email_mailbox`

| Campo | Tipo | Notas |
|-------|------|-------|
| `id` | TEXT PK | |
| `label` | TEXT | "Gmail personal" |
| `imap_host` | TEXT | |
| `imap_port` | INTEGER | default 993 |
| `imap_user` | TEXT | |
| `folder_path` | TEXT | ej. `INBOX/Maspeso/Bancos` |
| `instrument_id` | TEXT FK? | instrumento por defecto de la carpeta |
| `last_uid` | INTEGER? | cursor IMAP |
| `poll_interval_sec` | INTEGER | default 300 |
| `enabled` | INTEGER | 0/1 |
| `created_at` | TEXT | |

Credencial IMAP: Keychain entry keyed by `email_mailbox.id` — **no** en SQLite.

### `email_message`

| Campo | Tipo | Notas |
|-------|------|-------|
| `id` | TEXT PK | |
| `mailbox_id` | TEXT FK | |
| `message_id` | TEXT | RFC Message-ID (dedupe unique con mailbox) |
| `uid` | INTEGER | IMAP UID |
| `received_at` | TEXT | Date header |
| `from_address` | TEXT | |
| `subject` | TEXT | |
| `body_text` | TEXT | plain preferido; html stripped |
| `parse_status` | TEXT | `pending` · `parsed` · `ignored` · `failed` |
| `parser_key` | TEXT? | `bancolombia_debit_v1`, `nequi_out_v1`, … |
| `raw_stored_relpath` | TEXT? | `.eml` opcional en AppData |
| `created_at` | TEXT | |

Índice único: `(mailbox_id, message_id)`.

### `intercept_proposal`

| Campo | Tipo | Notas |
|-------|------|-------|
| `id` | TEXT PK | |
| `email_message_id` | TEXT FK | |
| `status` | TEXT | `pending` · `auto_confirmed` · `confirmed` · `dismissed` · `duplicate` |
| `instrument_id` | TEXT FK? | |
| `booked_at` | TEXT | YYYY-MM-DD |
| `period_month` | TEXT | derivado de booked_at |
| `direction` | TEXT | `in` \| `out` |
| `amount_minor` | INTEGER | |
| `currency` | TEXT | COP \| USD \| MXN |
| `category` | TEXT | mismas categorías v1 que imports |
| `label` | TEXT | comercio limpio |
| `raw_description` | TEXT | fragmento del mail |
| `merchant_key` | TEXT? | |
| `is_subscription` | INTEGER | 0/1 |
| `confidence` | REAL | 0–1 del parser |
| `dedupe_key` | TEXT | ver abajo |
| `ledger_entry_id` | TEXT FK? | set al confirmar |
| `created_at` | TEXT | |
| `resolved_at` | TEXT? | |

### Cambios en `ledger_entry`

| Campo nuevo | Tipo | Notas |
|-------------|------|-------|
| `source_kind` | TEXT | `import` · `manual` · `email` — default `import` si `batch_id` set, else infer |
| `proposal_id` | TEXT FK? | trazabilidad a `intercept_proposal` |

## Dedupe

Capas (en orden):

1. **Email:** `(mailbox_id, message_id)` — mismo mail no se reprocesa.
2. **Propuesta:** `dedupe_key = sha256(instrument_id | booked_at | direction | amount_minor | normalize(label))`.
3. **Contra ledger:** si existe `ledger_entry` activo (`excluded=0`) con mismo `dedupe_key` → propuesta `duplicate`.
4. **Contra import futuro:** al confirmar extracto mensual, marcar propuestas del mes ya cubiertas como `duplicate` (post-v1; spec preparada).

Normalización de label: minúsculas, sin tildes, trim, quitar sufijos `*1234`.

## Parsers v1 (determinísticos)

Sin LLM en camino feliz. Cada parser devuelve `ParsedMovement | null` + `confidence`.

### Bancolombia (piloto 1)

Plantillas objetivo (UNVERIFIED — validar con muestras reales del usuario):

| Tipo | Señales en subject/body | direction |
|------|-------------------------|-----------|
| Compra TC/débito | "COMPRA", monto `$`, comercio | `out` |
| Transferencia enviada | "TRANSFERENCIA", "ENVIASTE" | `out` |
| Transferencia recibida | "RECIBISTE", "ABONO" | `in` |
| Retiro ATM | "RETIRO", "CAJERO" | `out` |

Moneda: COP salvo mención USD explícita. Fecha: cuerpo o `received_at` en Bogotá.

### Nequi (piloto 2)

| Tipo | Señales | direction |
|------|---------|-----------|
| Envío | "Enviaste", "Transferiste" | `out` |
| Recibido | "Recibiste", "Te enviaron" | `in` |
| Compra QR | "Pagaste", "Compra" | `out` |

Nequi suele traer monto en formato `$ 12.345,67` — reutilizar `parse-amount` existente.

### Ontop (piloto 3)

Alertas HTML de `notifications@getontop.com` (Global Account en USD):

| Tipo | Señales | direction | moneda |
|------|---------|-----------|--------|
| Transferencia enviada | "transfer was sent", "Amount sent … USD" | `out` | USD (Amount sent) |
| Pago recibido | "payment has arrived", "Amount received" | `in` | USD |
| Statement / profile update | "statement is here", "Details updated" | — | ignore |

El lado COP en Bancolombia (Pexto / abono) llega por el parser Bancolombia; no dedupe entre cuentas.

### Desconocido

`parse_status = failed`; opcional botón "Analizar con agente" (LLM, **una** vez, usuario inicia) — fuera del MVP.

## Bandeja (UX)

**Ubicación:** Movimiento → pestaña o sección **Pendientes** (badge con count).

| Estado UI | Acción usuario |
|-----------|----------------|
| Pendiente | Confirmar · Editar categoría/monto · Descartar |
| Duplicada | Ver match · Descartar |
| Auto-confirmada | Aparece ya en lista del mes; deshacer 24h |

**No** modal bloqueante por mail. Tono calma ([ux/principles](../ux/principles.md)).

### Reglas de auto-confirmación (opt-in)

Tabla `intercept_auto_rule` (post-MVP mínimo; puede ser JSON en Profile v1):

| Campo | Ejemplo |
|-------|---------|
| `merchant_key` | `netflix` |
| `category` | `subscriptions` |
| `min_confidence` | 0.95 |

Solo aplica si el usuario activa "Confiar en recurrentes conocidos".

## Flujo técnico

```mermaid
sequenceDiagram
  participant Mail as Mail IMAP
  participant Rust as Tauri IMAP poll
  participant Parse as Parser registry
  participant DB as SQLite
  participant UI as Movimiento bandeja

  Mail->>Rust: nuevos UID en carpeta
  Rust->>DB: insert email_message
  Parse->>DB: intercept_proposal pending
  UI->>DB: confirm proposal
  DB->>DB: insert ledger_entry source_kind=email
```

- Poll: cada `poll_interval_sec` con app activa; al abrir app; manual "Sincronizar ahora".
- En segundo plano siempre: ningún comando Tauri que toque red, Keychain o notificaciones corre en el hilo de la ventana (`async` + `spawn_blocking`), y toda conexión tiene timeout.
- Buzón en solo lectura (`EXAMINE` + `BODY.PEEK`): Maspeso no marca correos como leídos.
- Por lotes: primero remitente/asunto; el cuerpo solo de correos que mencionan un banco soportado. `last_uid` avanza con cada lote, así cerrar la app a mitad no obliga a repetir.
- Background agresivo (app cerrada): fase **N3** de [notifications](./notifications.md) / [ADR 006](../decisions/006-local-notifications.md) — LaunchAgent opt-in; no bloquea N1.
- Dev shortcut: drop `.eml` en `AppData/email-inbox/` → mismo pipeline sin IMAP.

## Categorías

Mismas que [imports](./imports.md). Default si parser no infiere:

- `out` → `other`
- `in` → `other_income`

`merchant_key` + catálogo existente (`merchants.ts`) para enriquecer antes de mostrar bandeja.

## Notificaciones

Una `intercept_proposal` en `pending` alimenta el kind `intercept_pending` del dominio de alertas ([notifications](./notifications.md) · [ADR 006](../decisions/006-local-notifications.md)): badge en Movimiento + OS inmediato mientras la app está abierta (fase N1). Sync IMAP con app cerrada = fase N3 (LaunchAgent), no confundir con la agenda de pagos.

## Agente

| Tool / comportamiento | Cuándo |
|-----------------------|--------|
| Movimiento ya confirmado | cashflow, plan vs real |
| `listPendingIntercept` (nuevo) | "Tienes N movimientos por revisar" en briefing |
| No escribe propuestas solo | El agente no confirma intercepts sin acción explícita del usuario (v1) |

## Privacidad

- Cuerpo del mail en SQLite local; exportable/borrable con factory reset.
- LLM fallback: solo fragmento redactado, nunca mailbox completo.
- Analytics beta: eventos `intercept_sync`, `intercept_confirm` — **sin** montos ni subject ([ADR 003](../decisions/003-beta-behavior-analytics-local.md)).

## Decisiones cerradas

- Email transaccional bancario sí; open banking no.
- IMAP carpeta dedicada; el usuario controla qué entra con filtros.
- Confirmación por defecto manual; auto solo con regla explícita.
- Primeros parsers: Bancolombia + Nequi.
- `ledger_entry` es la única verdad de Movimiento; propuestas no cuentan en cashflow hasta confirmar.
- Credencial IMAP: Keychain (macOS) / Credential Manager (Windows) vía `keyring` por target.

## Aún abiertos

- Guardar `.eml` completo vs solo `body_text`.
- Reconciliación automática propuesta ↔ línea de extracto mensual.
- Parser Davivienda / Bold / Nu Colombia — bajo demanda.
- Linux: keyring nativo cuando se porte plataforma.

## Relación con imports

| Escenario | Comportamiento |
|-----------|----------------|
| Usuario solo email | Movimiento al día; extracto opcional a fin de mes |
| Usuario email + extracto mismo mes | Dedupe evita doble conteo; extracto puede traer movimientos que no generaron alerta |
| Sin email configurado | Imports siguen igual que Fase 4 |

## Criterios de aceptación (MVP)

1. Conectar IMAP y leer carpeta de prueba con ≥1 `.eml` Bancolombia parseado.
2. Propuesta visible en bandeja con monto, fecha, label correctos.
3. Confirmar → `ledger_entry` con `source_kind=email` y aparece en Movimiento/cashflow.
4. Re-ingestar mismo Message-ID → sin duplicar propuesta ni ledger.
5. Credencial IMAP en Keychain / Credential Manager; no aparece en export JSON de debug.

## Archivos de código (orientación)

| Área | Ruta prevista |
|------|----------------|
| Migración | `src-tauri/migrations/018_email_intercept.sql` |
| IMAP poll | `src-tauri/src/email/` |
| Parsers | `src/lib/email/parsers/` |
| Bandeja UI | `src/components/intercept-inbox.tsx` |
| Confirm | `src/lib/email/confirm-proposal.ts` |
| Settings | extender Conexiones en Ajustes |

Reutilizar: `parse-amount.ts`, `merchants.ts`, categorías de `import/categories.ts`, insert pattern de `manual-entry.ts`.
