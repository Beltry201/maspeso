# Roadmap por fases

Estado vivo. Ninguna fase avanza sin cerrar la anterior por escrito.

| Fase | Nombre | Estado |
|------|--------|--------|
| -1 | Trabajo de campo documental | **CERRADA** |
| 0 | Scaffold desktop + storage local | **Casi cerrada** (build OK) |
| 1 | Core: captura mínima + money picture | Pendiente |
| 2 | Agente maestro v1 (diagnóstico + prioridades) | Pendiente |
| 3 | Metas + plan del agente | Pendiente |
| 4 | Multi-divisa completa + import de extractos | Pendiente |

## Fase -1 — Trabajo de campo documental (CERRADA)

**Hecho:**
- Workspace + agent wiring (`.cursor/`: product-context, mcp shadcn, skills UI + finance + master-agent).
- `vision.md`, `product-boundaries.md`, este roadmap.
- Brand gates 0–3 + `sources.bib.md` (`docs/brand/`).
- Domain model 00–04 (`docs/domain-model/`).
- UX principles + interaction-rules + agent-setup.
- Specs de dominio (`docs/domains/*`).
- ADR 001: Tauri 2 + SQLite + React/shadcn.

**Criterio de cierre:** cumplido.

## Fase 0 — Scaffold (casi cerrada)

**Hecho:**
- App Tauri 2 + React + TypeScript + Vite (`npm run tauri build` → `Maspeso.app` + DMG).
- Tailwind v4 + shadcn (button, separator, skeleton) + tokens de marca (`src/index.css`).
- SQLite (`tauri-plugin-sql`) + migración `001_initial.sql` alineada al catálogo de entidades.
- Shell UI: foto del dinero (estado vacío) + CTA hacia el agente.
- Skills: `tauri-v2`, `personal-finance-coach`, UI + master-agent.
- Git inicializado (sin commits aún).

**Pendiente / diferido:**
- Cifrado at-rest del SQLite (recomendado en ADR → Fase 1).
- Firmar/notarizar macOS (distribución).

## Fase 1 — Core money picture

- Onboarding conversacional: salario/ingresos, deudas grandes, gastos fijos, suscripciones — capturados por el agente, no por formulario.
- Pantalla foto del dinero: libre este mes, runway, obligaciones próximas.

## Fase 2 — Agente maestro v1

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
