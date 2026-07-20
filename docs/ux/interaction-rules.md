# Reglas de interacción

Estos “detalles” son la diferencia entre UI amateur y producto serio. App desktop (ventana redimensionable).

## Cursor y affordance

| Elemento | Cursor / comportamiento |
|----------|-------------------------|
| `Button`, links de acción, filas clickeables, icon-buttons | `cursor-pointer` |
| Texto seleccionable / estático | default |
| Inputs / textarea | `cursor-text` |
| Drag handles | `cursor-grab` / `grabbing` |
| Disabled | `cursor-not-allowed` + `opacity` / `aria-disabled` |

Init con `npx shadcn@latest init --pointer` (o equivalente).

### Hover / focus

- Controles: cambio sutil de `background` / `border` vía variantes shadcn.
- No glow ni sombras multicapa como lenguaje por defecto.
- Focus visible siempre (`focus-visible:ring-*`).
- No quitar outlines sin reemplazo.

---

## Overflow

| Contexto | Regla |
|----------|-------|
| Ventana | Un scroll vertical principal; sin scroll horizontal de documento |
| Lista larga (deudas, mensajes) | `ScrollArea` con altura acotada; flex child `min-h-0` |
| Chat | Mensajes scrollean; input **fijo** al fondo del panel |
| Modales / sheets | Body scrollea; header/footer sticky si hace falta |
| Números / IDs | `tabular-nums`; truncate + title si no caben |

### Flex bug clásico

```txt
parent: flex flex-col min-h-0 (o h-screen)
child:  flex-1 min-h-0 overflow-auto
```

---

## Desktop / resize

- Layout usable desde ~1024 px de ancho; degradar con gracia a ventana estrecha (stack).
- Sidebars colapsables si hay nav.
- Touch no es primario, pero targets de click ≥ 32–36 px.

---

## Selectors y formularios

Usar primitivos shadcn/Radix — no `<select>` nativo a medias:

| Necesidad | Componente |
|-----------|------------|
| Lista corta (moneda, ciclo) | `Select` |
| Fecha | `Calendar` + `Popover` |
| On/Off | `Switch` |
| Monto | Input numérico + currency affix |

Captura preferida: **vía agente** (chips / mensajes), no forms largos. Forms solo en edición puntual.

---

## Dialogs / sheets

- Un solo modal a la vez.
- Escape y click outside cierran (salvo destructivo → `AlertDialog`).
- Edición puntual: preferir `Sheet` o dialog compacto.

---

## Loading, empty, error

| Estado | UI |
|--------|-----|
| Loading | `Skeleton` con forma del contenido |
| Empty | Mensaje + CTA ("Cuéntale al agente tu salario") |
| Error | Mensaje humano + reintentar; sin stack traces |

---

## Feedback

- Acciones cortas: toast (`sonner`)
- Destructivas: `AlertDialog`
- Agente pensando: indicador discreto en el hilo (no spinner de página completa)

---

## Motion

- 200–280 ms ease-out; respetar `prefers-reduced-motion`.
- El agente "escribe"; los números no animan en loop.
- Micro-celebración solo al completar aporte a meta.

---

## Checklist rápido antes de merge de UI

- [ ] ¿Existe un componente shadcn para esto?
- [ ] ¿Tokens semánticos (sin hex sueltos)?
- [ ] ¿Pointer en clickeables?
- [ ] ¿Hover + focus-visible?
- [ ] ¿Overflow/scroll con `min-h-0`?
- [ ] ¿Sin scroll horizontal de ventana?
- [ ] ¿Loading / empty / error?
- [ ] ¿Cero jerga en copy primario?
- [ ] ¿Una job por pantalla?
