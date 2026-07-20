# Design system (código)

**Estado: CERRADA** para Fase 0 · Tokens vivos en [`src/index.css`](../../src/index.css). Brief de marca: [`docs/brand/02-creative-concept.md`](../brand/02-creative-concept.md).

## Stack

| Capa | Elección |
|------|----------|
| Primitivos | shadcn/ui (new-york) + Radix + Tailwind v4 |
| Iconos | lucide-react |
| Display / UI | DM Sans Variable |
| Números | IBM Plex Sans + `font-variant-numeric: tabular-nums` (clase `.tabular`) |

Init: `components.json` en raíz. Agregar componentes con `npx shadcn@latest add …` (ver [agent-setup](./agent-setup.md)).

## Tokens semánticos (graphite & signal)

| Token | Hex | Uso |
|-------|-----|-----|
| `--background` / `papel` | `#F3F1EC` | Fondo app |
| `--card` / `cartón` | `#E8E4DC` | Superficies, inputs |
| `--foreground` / `tinta` | `#1C1B19` | Texto |
| `--muted-foreground` / `humo` | `#5C5954` | Meta, ayudas |
| `--primary` / `señal` | `#0F6E56` | CTA, progreso |
| `--warning` / `ámbar` | `#C47F17` | Atención suave |
| `--destructive` | `#B42318` | Destructivo / mora |
| `--radius` | `0.625rem` (~10px) | Controles; paneles chat pueden subir a 16px |

Usar clases semánticas (`bg-primary`, `text-muted-foreground`). Nunca hex sueltos en JSX.

## Catálogo instalado (Fase 0)

`button` · `separator` · `skeleton`

Ampliar bajo demanda (search → add → compose). Catálogo objetivo: ver skill `shadcn-ui`.

## Anti-territorio (UI)

Ver [02-creative-concept](../brand/02-creative-concept.md) § Anti-territorio y [principles](./principles.md). Resumen: sin púrpura/neón, sin 6 KPI cards, sin jerga en UI primaria, sin gamificación vacía.
