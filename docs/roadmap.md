# Roadmap por fases

Estado vivo. Ninguna fase avanza sin cerrar la anterior por escrito.

| Fase | Nombre | Estado |
|------|--------|--------|
| -1 | Trabajo de campo documental | **CERRADA** |
| 0 | Scaffold desktop + storage local | **CERRADA** |
| 1 | Core: captura mínima + money picture | **CERRADA** |
| 2 | Agente maestro v1 (diagnóstico + prioridades) | **Siguiente** |
| 3 | Metas + plan del agente | Pendiente |
| 4 | Multi-divisa completa + import de extractos | Pendiente |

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
- Cifrado at-rest del SQLite → Fase 2+.
- Firmar/notarizar macOS para distribución → cuando haya canal de release.

## Fase 1 — Core money picture (CERRADA)

**Criterio de cierre:** captura mínima conversacional escribe ledger local; foto muestra libre, runway y obligaciones; se puede editar lo puntual; hilo persiste.

**Hecho:**
- Onboarding scripted: ingreso → deuda → arriendo → suscripciones digitales → liquidez.
- Money picture derivado: libre este mes, runway, top 3 obligaciones.
- Menú post-captura: cambiar ingreso, liquidez, sumar deuda/suscripción.
- Hilo en SQLite (`conversation` / `message`) + resume de flujo en localStorage.
- Migración `002_cash_on_hand`.

## Fase 2 — Agente maestro v1 (siguiente)

- LLM real (proveedor TBD) con tools sobre ledger local.
- Diagnóstico + orden de ataque de deudas + detección de fugas.
- "¿Por qué?" expandible en toda recomendación.

## Fase 3 — Metas

- Crear meta en lenguaje natural ("quiero viajar a México en junio con 8M COP").
- Plan del agente hacia la meta; re-plan cuando la realidad cambia.

## Fase 4 — Multi-divisa completa + imports

- Cuentas/ingresos/deudas en USD y MXN con tasa manual o de referencia.
- Import CSV de extractos como acelerador de captura (no sync).

## Diferido indefinidamente

Open banking, inversión, multi-usuario, mobile. Ver [`product-boundaries.md`](product-boundaries.md).
