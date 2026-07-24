# ADR 006: Notificaciones locales del sistema

## Estado

Aceptado

## Contexto

Maspeso ya tiene señales in-app (briefing de Foto, bandeja de intercept, obligaciones con `dueDay`) pero **no** avisa fuera de la app. La marca pide notificaciones locales sobrias ([strategic brief](../brand/01-strategic-brief.md)); la visión prohíbe retención por culpa ([vision](../vision.md)).

Los pagos con fecha (TC `paymentDueDay`, deudas `dueDay`, suscripciones) piden un “cron”. En desktop local-first las opciones reales son:

1. Poll mientras la app está abierta (frágil si está cerrada).
2. Agenda nativa del OS (`UNUserNotificationCenter` en macOS) que dispara aunque la app esté quit.
3. LaunchAgent / helper en background.
4. Push cloud (APNs/FCM) — incompatible con local-first y sin servidor de datos financieros.

Tauri 2 ofrece `tauri-plugin-notification` para **notificaciones inmediatas**; no expone agenda portable que sobreviva al quit. Hace falta decidir capas y qué no construir.

## Decisión

| Tema | Elección |
|------|----------|
| Fuente de verdad | Tabla local `alert` (durable); OS es **canal** |
| Canal OS | Notification Center vía `tauri-plugin-notification` (inmediato) + schedule nativo macOS en fase N2 |
| Push cloud | **No** — sin APNs/FCM ni backend de push |
| Pagos con fecha | **Agenda local schedule-on-write** (`materializePaymentSchedule`), no cron server ni poll-the-world |
| Monto del aviso | Si hay [plan de pagos](../domains/payment-plan.md) (vivo/fijo), el copy de `payment_due` usa la **allocation del plan**; si no, la cuota mínima de la entidad |
| Quién “despierta” los vencimientos | macOS Notification Center (N2), no LaunchAgent de pagos |
| IMAP con app cerrada | LaunchAgent opt-in **solo** en fase N3; no mezclar con vencimientos |
| Tono | Anti-culpa: quiet hours, cap 3 OS/día, coalesce; ver [notifications](../domains/notifications.md) |
| Briefing Foto | Sigue siendo firma narrativa; **no** reemplaza la cola `alert` |

### Fases

| Fase | Entrega | Mecanismo |
|------|---------|-----------|
| **N1** | Núcleo de kinds + inbox + OS inmediato; agenda en SQLite + catch-up al abrir | Plugin + evaluadores TS; tick al focus |
| **N2** | `payment_due` + `obligation_digest` con app cerrada | Rust: schedule/cancel `UNUserNotificationCenter` por `alert_id` |
| **N3** | `intercept_pending` con app cerrada | LaunchAgent IMAP + Keychain existente |

## Consecuencias

- Spec de dominio: [`docs/domains/notifications.md`](../domains/notifications.md).
- Plugin + capabilities `notification:*`; permiso en primera alerta útil o onboarding suave.
- Migración SQLite: `alert`, `notification_delivery` (+ prefs).
- Deep link `maspeso://alert/{id}` para volver a la acción.
- Roadmap / vision dejan de tratar recordatorios solo como “Posterior” genérico.
- Email intercept permanece event-driven; N3 lo extiende sin cambiar el modelo de propuestas.

## No decide

- Acciones interactivas en la notificación sin abrir la app (Confirmar desde el banner).
- Persistencia exacta de prefs (tabla vs JSON) — al migrar.
- Equivalente Windows/Linux de schedule nativo.
- Kinds beyond (`month_close`, `runway_risk`, …) — documentados; no bloquean N1.

## Orden de implementación sugerido

1. Schema + motor `materializePaymentSchedule` + policy (dedupe, quiet hours) + inbox in-app.
2. `tauri-plugin-notification` + deep links + kinds event-driven (`intercept_pending`, `balance_*`).
3. Catch-up N1 para `payment_due` / digest.
4. N2: schedule nativo macOS + re-sync al mutar ledger.
5. N3: LaunchAgent IMAP solo si N1–N2 ya están en uso real.
