# Setup del agente (Cursor)

Para que el AI trabaje con el contexto correcto de Maspeso: producto, audiencia, dominio financiero y reglas de UI.

> **Estado: instalado.** El setup vive en `.cursor/` del repo.

## Instalado

| Tipo | Nombre | Rol |
|------|--------|-----|
| Rule (alwaysApply) | `.cursor/rules/product-context.mdc` | Audiencia CO 18–32, multi-divisa, anti-mega-form, mapa de docs, fase actual |
| Skill | `.cursor/skills/maspeso-master-agent/` | Contrato del agente maestro del producto |
| Skill | `.cursor/skills/personal-finance-coach/` | Expertise de finanzas personales al escribir specs y lógica |
| Skill | `.cursor/skills/tauri-v2/` | Commands Rust, capabilities, IPC Tauri 2 |
| Skill | `.cursor/skills/shadcn-ui/` | search → add → compose |
| Skill | `.cursor/skills/interface-design/` | Craft y jerarquía visual |
| Skill | `.cursor/skills/reviewing-ui/` | Checklist pre-merge de UI |
| MCP | `.cursor/mcp.json` → `shadcn` | Registry search/view/add |

## MCPs globales que este proyecto usa (no cablear de nuevo)

| MCP | Cuándo |
|-----|--------|
| `user-perplexity` | Research de brand con citas |
| `plugin-figma-figma` | Handoff / design system |
| `cursor-ide-browser` | Validación visual |

## Actualizar skills del ecosistema

```bash
npx skills check
npx skills update
```

## Prompt canónico — features de UI

```
Usa solo shadcn/ui + tokens semánticos (src/index.css).
No crees primitivos custom si existen en el registry.
Cumple docs/ux/interaction-rules.md (pointer, overflow, scroll, focus, empty/loading/error).
Una job por pantalla; sin jerga financiera en UI primaria.
Desktop-first (Tauri); ventana redimensionable sin scroll horizontal.
```

## Prompt canónico — cambios al agente maestro

```
Lee .cursor/skills/maspeso-master-agent/SKILL.md y docs/domains/master-agent.md.
Tono: directo, cálido, sin jerga, sin culpa ni miedo.
Captura mínima: pregunta solo lo que la recomendación necesita.
Multi-divisa: resume en COP; cita monto original + tasa + fecha.
Toda recomendación debe poder explicar su porqué en lenguaje simple.
```

## Prompt canónico — Rust / Tauri

```
Lee .cursor/skills/tauri-v2/SKILL.md.
Commands en lib.rs; registrar en generate_handler!; capabilities explícitas.
Paths vía app.path(); SQLite con tauri-plugin-sql (sqlite:maspeso.db).
```
