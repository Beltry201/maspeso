# Alertas y notificaciones locales

**Estado: EN CURSO** (N1: motor + inbox + OS inmediato) · ADR: [006-local-notifications](../decisions/006-local-notifications.md)

## Tesis

Maspeso **avisa cuando hay una decisión útil o un dato que se pudrió**. La alerta es un hecho local accionable; el Notification Center del Mac es solo un canal. La retención sigue [vision](../vision.md): el usuario vuelve porque el plan cambia con su realidad, **no por notificaciones de culpa**.

Contrato mental:

```
Evento del ledger / tiempo / IMAP
  → alert (SQLite, durable)
  → policy (¿mostrar? ¿OS? ¿coalesce?)
  → delivery: in-app + (opc) OS Notification Center
  → action → deep link → confirmar / pagar / actualizar / abrir agente
```

## Relación con lo existente

| Hoy | Rol en este dominio |
|-----|---------------------|
| Foto briefing `alert` / `opportunity` / `action` | Firma narrativa del agente; **no** reemplaza la cola durable `alert` |
| Bandeja intercept ([email-intercept](./email-intercept.md)) | Fuente de `intercept_pending` |
| Obligaciones / `dueDay` / `paymentDueDay` / `nextCharge` | Fuente de `payment_due` + `obligation_digest` (fechas) |
| [Plan de pagos](./payment-plan.md) | **Monto** de `payment_due` / digest cuando hay modo vivo o fijo: allocation del plan, no solo `minPayment` |
| `balanceUpdatedAt` (prompt agente >1 mes) | Fuente de `balance_stale` / `balance_confirm` |
| Cierre de mes ([ADR 004](../decisions/004-excel-como-ancla.md)) | Tipo `month_close` (ritual, no alarma) |

## Taxonomía

### Núcleo (v1 de notificaciones)

| `kind` | Disparador | Copy (tono) | Acción primaria | Canal OS default |
|--------|------------|-------------|-----------------|------------------|
| `intercept_pending` | Nueva `intercept_proposal` pending | “Bancolombia: $X en Y — ¿lo registro?” | Bandeja Pendientes / Confirmar | Sí (inmediata, app abierta) |
| `payment_due` | Deuda/sub/crédito con fecha en T−3 / T−1 / T0; no `satisfiedMonth` | “Mañana: [label] · $X” (+ “según tu plan” si hay allocation) | Obligaciones / marcar al día / seed agente | Sí (agenda OS) |
| `balance_stale` | Liquidez o deuda con `balanceUpdatedAt` > 30d (o null con movimientos recientes) | “El saldo de [cuenta] tiene más de un mes” | `set_instrument_balance` | Soft: máx 1×/semana |
| `balance_confirm` | Tras movimientos email/import sin saldo nuevo | “Con esos movimientos, ¿el saldo queda en ~$X?” | Confirmar cálculo o editar | Soft |
| `obligation_digest` | Lunes 09:00 (local) | “Esta semana: N pagos · $X en total” | Obligaciones ordenadas | Sí (1×/semana) |

### Beyond (mismo spec, fase posterior)

| `kind` | Notas |
|--------|-------|
| `month_close` | Cambio de mes → ritual ADR 004; regenera briefing; OS opcional una vez |
| `runway_risk` | Libre &lt; 0 o runway &lt; 1 mes — **solo in-app** primero |
| `income_expected` | Stream `certain` con `dueDay` pasado sin ingreso registrado ese mes |
| `goal_checkpoint` | Deadline −30/−7 días o plan mensual no aportado |
| `plan_needs_recalc` | Plan **fijo** con `needsRecalc` (deuda nueva / desfase) — **solo in-app**; deep link a Plan |
| `auto_rule_applied` | Intercept auto-confirmada: transparencia, no pide acción |

### Fuera de alcance permanente

- Scrape de SMS / push del banco ([ADR 005](../decisions/005-email-interceptor.md)).
- APNs / FCM / push cloud (rompe local-first).

---

## Agenda de pagos con fecha (no cron de servidor)

Los pagos que **ya tienen día** (TC `paymentDueDay`, deuda `dueDay`, suscripción `nextCharge`/ciclo) **no** usan cron cloud ni un daemon que despierte cada minuto. Usan **agenda local materializada** (schedule-on-write).

```mermaid
flowchart LR
  Entity["Debt / Sub / Credit dueDay"]
  Materialize["materializePaymentSchedule"]
  Alerts["alert rows fires_at T-3 T-1 T0"]
  OSSched["UNUserNotificationCenter schedule"]
  Deliver["OS dispara aunque app cerrada"]

  Entity --> Materialize
  Materialize --> Alerts
  Alerts --> OSSched
  OSSched --> Deliver
```

### Reglas de materialización

1. **Al crear/editar** una obligación con fecha (o al boot si la agenda está desfasada): `materializePaymentSchedule(entity)`.
2. Fecha real: dueDay 31 → clamp al último día del mes; zona `America/Bogotá`.
3. Upsert 1–3 filas `payment_due` con `fires_at` = T−3 / T−1 / T0 a las **09:00** (hora en prefs).
4. `dedupe_key` = `payment_due:{type}:{id}:{YYYY-MM}:{offset}` (una por ventana × mes).
5. Si T−3 ya pasó al materializar, solo crear ventanas futuras restantes.
6. **Horizonte:** mes corriente + siguiente. Al cruzar de mes / al abrir app, extender. No agenda infinita.
7. **Invalidación:** cambia `dueDay` / monto / archivo / `satisfiedMonth` = mes del `fires_at` → cancelar schedules OS + expire alerts + re-materializar si sigue activa.

### Fuentes de fecha

| Entidad | Campo ancla | Próxima fecha |
|---------|-------------|---------------|
| Deuda | `dueDay` (1–31) | Día N del mes si no pasó / no `satisfied` |
| Crédito (instrumento) | `paymentDueDay` | Igual; alinear con deuda vinculada si existe |
| Suscripción | `nextCharge`; si no, ciclo (`monthly` + ancla) | Avanzar al marcar cobrada / satisfacer mes |
| Digest semanal | Agregado | Un `obligation_digest` lunes 09:00 |

### Montos (alineación con Plan)

| Caso | Monto en `payment_due` / digest |
|------|----------------------------------|
| Sin modo de plan (`payment_plan.mode` null) | Cuota mínima / monto de la entidad |
| Plan **vivo** o **fijo** | Allocation del [plan](./payment-plan.md) (mínimo + extra de ataque) para esa deuda |
| Suscripción / crédito sin deuda vinculada | Monto de la entidad (el plan no las ataca) |

- Copy: si el monto viene del plan y hay extra → body incluye “según tu plan” (sin jerga).
- Acción primaria sigue siendo **Obligaciones** (marcar al día); seed puede abrir el agente. Deep link a **Plan** solo para `plan_needs_recalc`.
- **Invalidación extra:** al mutar el plan (`upsert_payment_plan`, vivo↔fijo, cuota, prioridad, buffer) → `rematerializeAllPaymentSchedules` (mismo tick que al mutar `dueDay`).

### Lenguaje del producto

Decimos **agenda / schedule local**, no “cron”, para no sugerir infraestructura de servidor. El job del usuario es el mismo (*el día X a las 9 avísame*); **quién despierta** es macOS Notification Center, no un worker nuestro.

### Anti-patrones

| Anti-patrón | Por qué no |
|-------------|------------|
| Cron server / APNs | Rompe local-first |
| `setInterval` cada minuto como única fuente | Frágil con app cerrada; race con quiet hours |
| LaunchAgent solo para pagos | Innecesario; OS agenda notificaciones locales |
| Un solo digest semanal en lugar de T−3/T−1/T0 | Pierde precisión por obligación |

---

## Arquitectura

```mermaid
flowchart TB
  subgraph sources [Fuentes]
    IMAP[IMAP sync]
    Ledger[Ledger change materialize agenda]
    OSFire[OS dispara schedule nativo]
  end

  subgraph engine [Alert engine local]
    Eval[Evaluators + materializePaymentSchedule]
    Policy[Policy quiet hours coalesce caps]
    Store[(alert + delivery_log)]
  end

  subgraph channels [Canales]
    Inbox[Inbox in-app]
    Foto[Foto badge + Para hoy]
    OS[Notification Center macOS]
  end

  subgraph actions [Acciones]
    Deep[Deep link maspeso://alert/id]
    Agent[Seed al agente]
    Mut[Confirmar / saldo / satisfied]
  end

  IMAP --> Eval
  Ledger --> Eval
  Eval --> Store
  Store --> Policy
  Policy --> Inbox
  Policy --> Foto
  Policy --> OS
  OSFire --> Policy
  OS --> Deep
  Inbox --> Mut
  Deep --> Mut
  Deep --> Agent
```

| Capa | Dónde |
|------|--------|
| Motor / evaluadores | TypeScript + SQLite (`src/lib/alerts/` previsto) |
| OS inmediato | `tauri-plugin-notification` |
| Agenda que sobrevive quit | Rust + **UNUserNotificationCenter** (fase N2) |
| IMAP con app cerrada | LaunchAgent opt-in (fase N3; **no** para pagos) |

**Deep links:** `maspeso://alert/{id}` (o `?alert=`). Click OS → focus app → router a bandeja / Obligaciones / agente con `seed`.

---

## Modelo de datos

### `alert`

| Campo | Tipo | Notas |
|-------|------|-------|
| `id` | TEXT PK | |
| `kind` | TEXT | enum taxonomía |
| `status` | TEXT | `active` · `acted` · `dismissed` · `expired` · `suppressed` |
| `priority` | TEXT | `high` · `normal` · `low` |
| `title` | TEXT | Copy OS + inbox |
| `body` | TEXT | |
| `payload_json` | TEXT | ids entidad, montos, `seed`, deep link, `offset` |
| `dedupe_key` | TEXT | único entre activas |
| `fires_at` | TEXT | ISO; cuándo es elegible |
| `expires_at` | TEXT? | |
| `created_at` | TEXT | |
| `resolved_at` | TEXT? | |

Índice único parcial (o enforce en app): una `dedupe_key` activa a la vez.

### `notification_delivery`

| Campo | Tipo | Notas |
|-------|------|-------|
| `id` | TEXT PK | |
| `alert_id` | TEXT FK | |
| `channel` | TEXT | `in_app` · `os` |
| `delivered_at` | TEXT | |
| `os_id` | TEXT? | id nativo si aplica |

### Preferencias (`notification_prefs` o JSON en profile)

| Preferencia | Default |
|-------------|---------|
| Master OS | off hasta permiso concedido |
| Por `kind` | OS / solo in-app / off |
| Quiet hours | 21:00–08:00 `America/Bogotá` |
| Cap OS / día | **3** |
| Hora de avisos de pago | 09:00 |
| Digest semanal | on |
| Coalesce intercepts | on (“N movimientos por confirmar”) |
| Coalesce ≥3 `payment_due` mismo día T0 | on (“Hoy: 3 pagos · $X”) |

---

## Policy anti-culpa (no negociable)

- Prohibido: “estás atrasado”, “deuda peligrosa”, rojo alarmista, stacks de 10 toasts.
- Ámbar de marca solo como acento suave ([creative concept](../brand/02-creative-concept.md)).
- `runway_risk` y urgencia fuerte: **in-app primero**; OS solo si el usuario lo activa.
- Una alerta = una acción clara; si no hay acción, es briefing, no alerta.
- Coalesce intercepts y pagos del mismo día según prefs.
- Respetar `satisfiedMonth` / propuestas resueltas → expire + cancel OS.

### Copy: bien / mal

| Bien | Mal |
|------|-----|
| “Mañana: cuota tarjeta · $450.000” | “¡URGENTE! Paga ya o generarás intereses” |
| “Bancolombia: $32.000 en Éxito — ¿lo registro?” | “Tienes movimientos sin categorizar. ¡Actúa!” |
| “El saldo de Nequi tiene más de un mes” | “Tus datos están desactualizados y no puedes confiar” |
| “Esta semana: 4 pagos · $1.2M” | “Vas mal de plata esta semana” |

---

## Disparadores por kind

### `payment_due`

Ver [Agenda](#agenda-de-pagos-con-fecha-no-cron-de-servidor). Ventanas T−3, T−1, T0. `satisfiedMonth` del mes → expire + cancel OS.

### `balance_stale`

- Event-driven: al abrir app / cambio de ledger.
- Umbral: `balanceUpdatedAt` null o &gt; 30 días (alineado al system prompt del agente).
- Soft schedule opcional N2: domingo 10:00 re-evalúa; si no hay stale, no notifica.
- Máx 1 OS/semana por instrumento.

### `balance_confirm`

- Solo event-driven (post-confirm intercept / post-import que toque instrumento).
- Hipótesis: `saldo_prev ± Σ movimientos` si hay saldo previo; usuario confirma o edita.
- **No** auto-escribir saldo.

### `obligation_digest`

- Schedule semanal lunes 09:00 (materializado + OS en N2).
- Contenido: pendientes con due en la semana + total COP.
- Deep link a Obligaciones.

### `intercept_pending`

- Solo event-driven (IMAP → proposal `pending`).
- OS inmediato en N1 (app abierta); N3 helper si se quiere con app cerrada.
- Badge en Movimiento.

---

## Fases de entrega

| Fase | Qué entrega | Cómo |
|------|-------------|------|
| **N1 — App viva** | Núcleo + inbox + OS inmediato; agenda pagos en SQLite + catch-up al abrir | `tauri-plugin-notification` + `materializePaymentSchedule` + tick al focus (~15 min) |
| **N2 — Agenda sobrevive quit** | `payment_due` + `obligation_digest` (+ stale weekly opcional) | Rust: UNUserNotificationCenter schedule/cancel por `alert_id`; re-sync al mutar ledger |
| **N3 — Correo con app cerrada** | `intercept_pending` sin abrir Maspeso | LaunchAgent IMAP opt-in (mismo Keychain). **No** LaunchAgent para pagos |

**Catch-up N1:** si la app estuvo cerrada el día del pago, al abrir se entregan in-app las `fires_at <= now` activas **sin** spam OS retroactivo (no reenviar notificaciones del pasado al Notification Center).

**N2 es el contrato correcto** para TC/subs. El tick de N1 es red de seguridad, no el diseño final.

---

## UX

| Superficie | Regla |
|------------|-------|
| Inbox in-app | Badge en rail (Movimiento = intercept; Foto = resto) + lista **Para hoy** colapsable en Foto. No segundo dashboard |
| Permiso macOS | Pedir en onboarding suave o en la **primera alerta útil**, nunca en cold start vacío |
| Copy permiso | “Avisos en tu Mac para pagos y movimientos. Tus datos no salen de la máquina.” |
| Ajustes → Notificaciones | Toggles por kind + quiet hours + “Probar aviso” |
| Tono | Calma ([ux/principles](../ux/principles.md)); ámbar suave, no rojo de alarma |

### Agente

| Tool / comportamiento | Cuándo |
|-----------------------|--------|
| `listActiveAlerts` | Lectura; briefing puede citar pendientes |
| `dismissAlert` | Opcional; el usuario también descarta desde UI |
| No inventa alertas OS | Solo el motor determinista crea filas `alert` |
| Mutaciones de dinero | Siguen `proposeChange` / Aplicar |

---

## Matriz kind × canal × acción × dedupe

| kind | In-app | OS default | Acción | Ejemplo `dedupe_key` |
|------|--------|------------|--------|----------------------|
| `intercept_pending` | Badge Movimiento | Inmediata (N1) | Confirmar / editar / descartar | `intercept_pending:{proposalId}` o coalesce `intercept_pending:batch:{day}` |
| `payment_due` | Para hoy | Agenda (N2) | Obligaciones / satisfied | `payment_due:debt:{id}:2026-08:t1` |
| `balance_stale` | Para hoy | Soft 1×/sem | Actualizar saldo | `balance_stale:{instrumentId}:{YYYY-Www}` |
| `balance_confirm` | Para hoy | Soft | Confirmar / editar | `balance_confirm:{instrumentId}:{day}` |
| `obligation_digest` | Para hoy | Lunes | Abrir Obligaciones | `obligation_digest:{YYYY-Www}` |

---

## Decisiones cerradas

- Alertas durables en SQLite; OS es canal, no fuente de verdad.
- Agenda schedule-on-write para pagos con fecha; no cron server ni LaunchAgent de vencimientos.
- Local-only: `tauri-plugin-notification` + UNUserNotificationCenter; sin APNs/FCM.
- Policy anti-culpa + quiet hours + cap 3 OS/día.
- Briefing de Foto ≠ cola `alert`.
- Fases N1 → N2 → N3 como arriba.

## Aún abiertos

- Persistencia exacta de prefs (tabla vs JSON en profile) — se cierra al migrar.
- Acciones interactivas en la notificación OS (Confirmar sin abrir app) — nice-to-have post-N2.
- Windows/Linux: equivalente de schedule nativo cuando se porte plataforma.

## Criterios de aceptación (docs → impl)

### Spec (esta pasada)

1. Taxonomía + schema + policy + deep links + fases N1–N3 documentados.
2. ADR 006 aceptado.
3. Roadmap / vision / dominios relacionados enlazan aquí.

### N1 (implementación posterior)

1. Plugin notification + capabilities + permiso.
2. Migración `alert` + `notification_delivery`.
3. `materializePaymentSchedule` + evaluadores intercept / balance / digest.
4. Inbox “Para hoy” + OS inmediato + deep link.
5. Tests de dedupe y quiet hours sin UI.
6. Catch-up in-app sin spam OS retroactivo.

### N2

1. Schedule/cancel nativo por `alert_id` para `payment_due` y digest.
2. Re-sync al mutar ledger; avisos llegan con app cerrada.

### N3

1. LaunchAgent IMAP opt-in; `intercept_pending` con app cerrada.

## Archivos de código (orientación post-spec)

| Área | Ruta prevista |
|------|----------------|
| Migración | `src-tauri/migrations/0xx_alerts.sql` |
| Motor | `src/lib/alerts/` (`materialize.ts`, `policy.ts`, `deliver.ts`) |
| OS plugin | `@tauri-apps/plugin-notification` + capabilities |
| Schedule nativo N2 | `src-tauri/src/alerts_schedule.rs` |
| UI Para hoy | bloque en Foto + badge rail |
| Prefs | Ajustes → Notificaciones |

## Relación con otros dominios

| Dominio | Vínculo |
|---------|---------|
| [email-intercept](./email-intercept.md) | Emite `intercept_pending`; N3 extiende sync |
| [money-picture](./money-picture.md) | Superficie “Para hoy”; briefing no duplica cola |
| [debts-credits](./debts-credits.md) / [subscriptions](./subscriptions.md) | Fechas → agenda `payment_due` |
| [payment-plan](./payment-plan.md) | Montos de aviso = allocation del plan si hay modo; rematerialize al cambiar plan |
| [master-agent](./master-agent.md) | Lee alertas; no las inventa |
| [brand brief](../brand/01-strategic-brief.md) | Touchpoint “Notificaciones locales — sobrias” |
