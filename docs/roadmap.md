# Roadmap por fases

Estado vivo. Ninguna fase avanza sin cerrar la anterior por escrito.

| Fase | Nombre | Estado |
|------|--------|--------|
| -1 | Trabajo de campo documental | **CERRADA** |
| 0 | Scaffold desktop + storage local | **CERRADA** |
| 1 | Core: captura mínima + money picture | **CERRADA** |
| 2 | Agente maestro v1 (diagnóstico + prioridades) | **CERRADA** |
| 3 | Metas + plan del agente | **CERRADA** |
| 4 | Multi-divisa completa + import de extractos | **CERRADA** |
| 5 | Inversiones: renta fija + agente asesor | **EN CURSO** |

## Fase -1 — Trabajo de campo documental (CERRADA)

**Hecho:**
- Workspace + agent wiring (`.cursor/`: product-context, mcp shadcn, skills UI + finance + master-agent + tauri-v2).
- `vision.md`, `product-boundaries.md`, este roadmap.
- Brand gates 0–3 + `sources.bib.md` (`docs/brand/`).
- Domain model 00–04 (`docs/domain-model/`).
- UX principles + interaction-rules + design-system + agent-setup.
- Specs de dominio (`docs/domains/*`).
- ADR 001: Tauri 2 + SQLite + React/shadcn.

## Fase 0 — Scaffold (CERRADA)

**Criterio de cierre:** app desktop corre en macOS con SQLite local, tokens de marca y shell de money picture; repo en GitHub.

**Hecho:**
- App Tauri 2 + React + TypeScript + Vite (`npm run tauri build` → `Maspeso.app`).
- Tailwind v4 + shadcn + tokens (`src/index.css`, `docs/ux/design-system.md`).
- SQLite (`tauri-plugin-sql`) + migración `001_initial.sql`.
- Shell UI: foto del dinero (vacío) + CTA hacia el agente; guarda ante abrir Vite en browser.
- Skills de proyecto + `git` + remoto `Beltry201/maspeso`.

**Diferido a fases posteriores (no bloquea cierre):**
- Cifrado at-rest del SQLite → post-v1.
- Firmar/notarizar macOS para distribución → cuando haya canal de release.

## Fase 1 — Core money picture (CERRADA)

**Criterio de cierre:** captura mínima conversacional escribe ledger local; foto muestra libre, runway y obligaciones; se puede editar lo puntual; hilo persiste.

**Hecho:**
- Onboarding scripted: ingreso → deuda → arriendo → suscripciones digitales → liquidez.
- Money picture derivado: libre este mes, runway, top 3 obligaciones.
- Menú post-captura: cambiar ingreso, liquidez, sumar deuda/suscripción.
- Hilo en SQLite (`conversation` / `message`) + resume de flujo en localStorage.
- Migración `002_cash_on_hand`.

## Fase 2 — Agente maestro v1 (CERRADA)

**Criterio de cierre:** LLM real con tools sobre ledger local; diagnóstico + orden de ataque + fugas; "¿Por qué?" expandible; mutaciones solo con confirmación del usuario.

**Hecho:**
- ADR 002: multi-proveedor (xAI / Anthropic / OpenAI / custom) + pestaña Conexiones; modelo global con picker.
- Loop de tools: lectura (`getMoneyPicture`, lists) + `createRecommendation` + `proposeChange`.
- Diagnóstico / prioridades / fugas vía prompt + tools; stream SSE + markdown en chat.
- Mutaciones al ledger con Aplicar / No (pedido del usuario o razonamiento del LLM).
- Recomendaciones tipadas con rationale ("¿Por qué?") + Aplicar / Descartar si hay `payload.mutation`.
- Resolución robusta de deudas/suscripciones por id, nombre o resumen.
- Captura scripted Fase 1 intacta; Cancelar en ajustes del menú.
- Migración `003_recommendation`.

**Diferido (no bloquea cierre):**
- `setAssumption` como entidad B formal → cuando haga falta.
- Modo offline degradado; keychain para API keys; cifrado at-rest SQLite.

## Fase 3 — Metas (CERRADA)

**Hecho:**
- Migración `004_goal_plan` (`plan_monthly_minor`).
- Mutaciones con Aplicar: `create_goal`, `update_goal`, `set_goal_plan`, `add_contribution`, `set_goal_status`.
- Tools: `listGoals` + meta hero en `getMoneyPicture`.
- Foto: meta hero con progreso, plan y deadline; **Aportar** / **Ajustar plan**.
- Menú: chip "Nueva meta" (captura NL).

**Diferido (no bloquea):**
- UI multi-meta, aportes automáticos.

## Fase 4 — Multi-divisa + imports (CERRADA)

**Criterio de cierre:** extractos importables con confirmación; multi-cuenta; cashflow usable; entidades en USD/MXN con tasa.

**Hecho (imports):**
- Modal **Traer extracto** (Excel/CSV/pantallazo/PDF) → brief → confirmar.
- Migraciones `005_import_ledger` + `006_bank_accounts` (universo cuenta → instrumento → extractos).
- Cola batch (hasta 24 meses), dedupe, suscripciones editables del lote.
- PDF con pdfjs (legacy + `streamTextContent` para WebKit/Tauri).
- Brief: edición inline de categoría por movimiento.
- Spec: [`docs/domains/imports.md`](domains/imports.md).

**Hecho (cashflow):**
- Barras entra/sale + categorías consolidadas en **USD**; tool `getCashflow`.

**Hecho (multi-divisa):**
- Ingreso / deuda / suscripción / meta aceptan `currency` COP|USD|MXN (USD/MXN en centavos).
- Agente: `getExchangeRates` (TRM) antes de proponer FX; cita tasa + equivalente COP.
- MoneyPicture en COP; cashflow de extractos en USD.

**Adelantado (percepción del agente):** fecha en prompt; `calculate`, `dateMath`, `getExchangeRates`, `webSearch`/`fetchUrl`.

**Diferido (no bloquea):**
- UI de tasa FX editable a mano (hoy: TRM vía agente).
- Reemplazar/fusionar un mes ya confirmado.
- Convertir TC automáticamente en `Debt`.

## Fase 5 — Inversiones (EN CURSO)

**Criterio de cierre:** el usuario registra cajitas y CDTs por chat con Aplicar; la Foto muestra liquidez remunerada y plata con candado; el agente recomienda productos concretos con tasas verificadas en runtime y cruza la decisión contra deuda/colchón/metas.

**Alcance:**
- Frontera redefinida en [`product-boundaries.md`](product-boundaries.md): orientación de inversión sí; ejecución, custodia y sync con brokers no.
- Dominio renta fija: cajitas (liquidez remunerada) + CDT (plata con candado, vencimiento como evento de asignación). Spec: [`docs/domains/investments.md`](domains/investments.md).
- Doctrina de inversión con evidencia en [`master-agent-knowledge.md`](domains/master-agent-knowledge.md) + destilada al system prompt.
- Tools `listInvestments` + mutaciones `create/update/close_investment` vía Aplicar.

**Diferido (no bloquea cierre):**
- Bolsa / renta variable: diseñada en la spec, implementación en la siguiente iteración.
- Cotizaciones en vivo / APIs de mercado; notificación local de vencimiento de CDT (se integra al dominio de notificaciones).

## Siguiente

Uso real y pulido: agente con cashflow + metas + multi-divisa. Sin fase numerada obligatoria.

- **Hecho:** shell navegable post–Fase 4 — rail Foto · Movimiento · Metas + agente dockeado (reflow, sin overlay en desktop). Ver [`docs/ux/principles.md`](ux/principles.md).
- **Decidido:** amarres contra el benchmark del Excel de presupuesto — plan vs real mensual, fecha "libre de deudas", cierre de mes. Ver [ADR 004](decisions/004-excel-como-ancla.md).
- **Hecho:** amarre 2 — fecha "libre de deudas" derivada (`src/lib/debt-free.ts`): línea en la Foto bajo el orden de pago + tool `getDebtFreeProjection`. Si falta cuota/tasa, la línea pide lo que falta.
- **Hecho:** Plan de pagos — vista rail (`payment-plan.ts` + modos vivo/fijo + avalanche). Spec: [`docs/domains/payment-plan.md`](domains/payment-plan.md).
- **En spec:** interceptor de movimientos por email (IMAP local → bandeja → `ledger_entry`). Bancolombia + Nequi primero. Ver [ADR 005](decisions/005-email-interceptor.md) · [`docs/domains/email-intercept.md`](domains/email-intercept.md).
- **En spec:** alertas y notificaciones locales (correo→transacción, próximo pago vía agenda OS, saldo, obligaciones). Sin push cloud. Ver [ADR 006](decisions/006-local-notifications.md) · [`docs/domains/notifications.md`](domains/notifications.md).
- **En spec:** onboarding full-setup por chat (6 actos: persona → LLM → foto base → meta → movimiento → graduación + capa UX world-class). Ver [`docs/ux/onboarding.md`](ux/onboarding.md).
- **Hecho (código):** Windows x64 — keyring Credential Manager, notifs sin sonido macOS, copy multiplataforma, bundle NSIS, CI en tag `v*` (`.github/workflows/release.yml`). Beta sin code signing (SmartScreen manual). Smoke en PC Windows del equipo. Ver [ADR 001](decisions/001-local-first-desktop.md).
- **Hecho (código):** auto-update in-app (`tauri-plugin-updater` + `latest.json` en GitHub Releases). Repo público en beta. Desde **0.2.0**: aviso al abrir + Ajustes → Buscar actualización. Quien viene de 0.1.x reinstala una vez.

## Diferido indefinidamente

Open banking, ejecución de órdenes / trading, multi-usuario, mobile, Linux. Ver [`product-boundaries.md`](product-boundaries.md).
