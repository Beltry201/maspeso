---
name: shadcn-ui
description: Manage shadcn/ui components — search, install via CLI, compose, and style with semantic tokens. Use when building or editing any UI, adding components, creating pages/forms/dashboards, or when the user mentions shadcn, Radix, Tailwind components, or a UI element (button, dialog, table, sidebar, form, calendar).
---

# shadcn/ui

El proyecto usa **shadcn/ui + Radix + Tailwind v4 + lucide-react** en `marketplace` y `admin`. Los componentes se copian al repo vía CLI — son propiedad nuestra, pero **no se inventan**: se instalan.

## Workflow: search → add → compose

```bash
npx shadcn@latest search <query>     # descubrir qué existe en el registry
npx shadcn@latest add button dialog table sidebar
npx shadcn@latest view <component>   # inspeccionar antes de instalar
```

1. Antes de escribir UI custom, buscar en el registry. Un componente que falta se **instala**, no se copia de memoria.
2. Componer primitivos: Dashboard ≈ `Sidebar` + `Card` + `Table`/Chart · Settings ≈ `Tabs` + `Card` + form controls · Filtros ≈ `Select`/`Popover`/`Command` · Confirmación ≈ `Dialog`/`AlertDialog`.
3. Verificar props/variantes reales en el código instalado en `components/ui/` — nunca alucinar variantes.

## Init de un app nuevo

```bash
npx shadcn@latest init --pointer
```

`--pointer` agrega `cursor: pointer` a botones (Tailwind v4 los deja en `default`). Si el proyecto ya está init sin el flag, agregar a `globals.css`:

```css
@layer base {
  button:not(:disabled),
  [role="button"]:not(:disabled) {
    cursor: pointer;
  }
}
```

## Reglas de composición

- **Tokens semánticos** siempre: `bg-primary`, `text-muted-foreground`, `border-border`, `bg-destructive`. Nunca `bg-blue-500` ni hex sueltos en JSX.
- **Forms**: react-hook-form + zod + `Form`/`FormField`/`FormMessage`. Errores con texto, no solo color.
- **`cn()`** para clases condicionales; variantes con CVA en el componente, no strings largos repetidos en call sites.
- No romper la accesibilidad de Radix (focus trap, teclado, aria) al estilizar.
- Dialogs necesitan `DialogTitle` (accesibilidad); en mobile preferir `Sheet`.
- Spacing con `gap-*` en flex/grid, no `space-y-*` manual entre hermanos.

## Catálogo mínimo del producto

`button input textarea label select checkbox switch radio-group dialog alert-dialog sheet dropdown-menu popover command tabs separator badge card table skeleton sonner tooltip avatar sidebar calendar form scroll-area`

## Referencia del proyecto

- Sistema y catálogo: `docs/ux/design-system.md`
- Pointer, hover, overflow, scroll, selectors, estados: `docs/ux/interaction-rules.md` (incluye checklist pre-merge)
- Composición por superficie: `marketplace/docs/ux/overview.md`
