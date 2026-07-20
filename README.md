# Maspeso

App de escritorio **personal** de presupuesto y metas financieras. UI mínima; la inteligencia vive en un **agente maestro** experto en finanzas personales.

**Audiencia ancla:** jóvenes 18–32 en Colombia (graduándose, recién egresados, maestría), con manejo de divisas (COP base + USD + MXN).

**Stack (ADR 001):** Tauri 2 · React · TypeScript · Tailwind · shadcn/ui · SQLite local.

## Desarrollo

```bash
npm install
npm run tauri dev
```

Usa la **ventana nativa Maspeso**, no la pestaña `http://localhost:1420` (ahí no hay runtime Tauri ni SQLite).

Requisitos: Node 20+, Rust (rustup), Xcode CLT en macOS.

### Reset DB local (dev)

Si una migración ya aplicada se modifica, sqlx falla con `migration N was previously applied but has been modified`. En macOS:

```bash
rm -f "$HOME/Library/Application Support/app.maspeso.desktop/maspeso.db"*
```

Luego reinicia `npm run tauri dev`. **No edites** migraciones ya aplicadas; crea `003_…sql` en su lugar.

## Mapa de documentación

| Ruta | Contenido |
|------|-----------|
| [`docs/vision.md`](docs/vision.md) | Qué debe lograr el producto |
| [`docs/product-boundaries.md`](docs/product-boundaries.md) | Qué es / qué NO es |
| [`docs/roadmap.md`](docs/roadmap.md) | Fases y estado |
| [`docs/brand/`](docs/brand/) | Research → brief → concepto → handoff |
| [`docs/domain-model/`](docs/domain-model/) | Modelos antes de schema |
| [`docs/ux/`](docs/ux/) | Principios, interacción, setup del agente |
| [`docs/domains/`](docs/domains/) | Specs por dominio |
| [`docs/decisions/`](docs/decisions/) | ADRs |

## Filosofía

- **Anti-mega-form:** captura mínima; el agente pregunta lo que falta.
- **El agente es el experto**, no la UI.
- **Local-first:** datos financieros en la máquina del usuario.
