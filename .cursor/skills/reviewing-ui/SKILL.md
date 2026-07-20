---
name: reviewing-ui
description: Pre-merge UI quality review against the product's UX checklist — tokens, pointer, states, overflow, accessibility, trust patterns. Use when the user asks to review, audit, or check UI/UX quality of a screen, component, branch, or before merging frontend changes.
---

# Reviewing UI

Auditar UI de `marketplace`/`admin` contra los estándares del producto. Revisar los archivos `.tsx`/`.css` cambiados (o la pantalla indicada) y reportar hallazgos con severidad.

## Checklist (de `docs/ux/interaction-rules.md`)

Por cada vista/componente cambiado, verificar:

1. **Componentes**: ¿existe un componente shadcn para esto y se usó? ¿Hay divs crudos actuando como button/select/dialog?
2. **Tokens**: ¿solo tokens semánticos? Flag de `bg-blue-500`, hex, o paletas ad-hoc.
3. **Pointer**: clickeables con `cursor-pointer`; disabled con `cursor-not-allowed` + estado visual.
4. **Hover + focus-visible** en todo control; outlines nunca removidos sin reemplazo.
5. **Estados de datos**: loading (`Skeleton` con forma real), empty (mensaje + CTA), error (humano + reintentar).
6. **Overflow/scroll**: alturas acotadas + `min-h-0` en hijos flex que scrollean; scroll horizontal solo en wrapper de tabla; sin scroll horizontal de página en mobile.
7. **Overlays**: Escape y click-outside cierran; destructivo con `AlertDialog`; un modal a la vez.
8. **Accesibilidad**: `Label` asociado, errores con texto, teclado completo, touch targets ≥ 44px, `DialogTitle` presente.
9. **Jerarquía**: un focal point por vista; un CTA primario, secundarios subordinados (`outline`/`ghost`).
10. **Confianza (marketplace)**: badge de verificación visible, estados de booking en lenguaje humano, sin urgencia falsa.

## Formato de reporte

- 🔴 **Crítico**: rompe interacción, accesibilidad o tokens — bloquea merge
- 🟡 **Mejora**: inconsistencia con el sistema — arreglar pronto
- 🟢 **Pulido**: detalle opcional

Cada hallazgo: archivo:línea, qué está mal, y el fix concreto (componente/token/clase correcta).

## Verificación visual

Si hay dev server corriendo, abrir la pantalla en el browser y verificar en viewport mobile y desktop: overflow roto, estados vacíos, jerarquía. Adjuntar screenshots de lo encontrado.

Para crítica de dirección visual (jerarquía, densidad, firma del producto), usar además el skill `interface-design`.
