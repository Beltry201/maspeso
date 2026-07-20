# Fase 3 — Handoff de diseño

**Estado: CERRADA** (brief escrito). Export visual (Figma / Claude Design) = siguiente paso cuando se pida; este doc es el contrato para generarlo.

---

## Resumen ejecutivo

| Item | Valor |
|------|-------|
| Producto | Maspeso — desktop personal, presupuesto + metas + agente |
| Audiencia | 18–32 Colombia; multi-divisa COP/USD/MXN |
| Arquetipo | Sage + Caregiver — "la guía que te calma" |
| Concepto | **La foto clara** (enfoque / nitidez) |
| Promesa | "Tu plata, en claro." |

Material fuente: [`00`](./00-psychographic-dossier.md) · [`01`](./01-strategic-brief.md) · [`02`](./02-creative-concept.md) · [`sources.bib.md`](./sources.bib.md).

## Tokens a materializar

Tomar la tabla cromática y tipográfica de [`02-creative-concept.md`](./02-creative-concept.md) y exportar a:

- CSS variables / Tailwind theme (`--background`, `--foreground`, `--primary`, `--muted`, `--destructive`, `--warning`).
- Tipografía: DM Sans o Sora (display) + IBM Plex Sans o DM Sans (UI) con tabular nums.

## Superficies a diseñar (prioridad)

1. **Foto del dinero** — libre este mes, runway, próxima obligación; un CTA hacia el agente.
2. **Conversación con el agente** — mensajes, chips de acción ("Registrar deuda", "Sí, prioriza esta"), input.
3. **Onboarding mínimo** — 3–5 preguntas conversacionales, no wizard de 12 pasos.
4. **Metas** — una meta hero + progreso; lista secundaria.
5. **Edición puntual** — sheet/dialog para corregir un monto cuando el agente lo pide.

## Prompt canónico (pegar en Claude Design / Figma AI)

```
Diseña UI desktop para Maspeso, app personal de finanzas (no banco).
Concepto: "la foto clara" — un número nítido, poco ruido.
Paleta: fondo #F3F1EC, texto #1C1B19, primary #0F6E56, warning #C47F17, danger #B42318.
Tipo: DM Sans / IBM Plex Sans, números tabulares grandes.
Tono: calmado, experto, sin culpa. Sin púrpura, sin neón, sin confetti, sin 6 KPI cards.
Pantallas: (1) money picture (2) chat con agente (3) meta en progreso.
Una job por pantalla. shadcn-like components, radius 8–12px.
```

## Checklist de validación

- [ ] Primer viewport: marca/producto + un número + una frase + un CTA (no dashboard).
- [ ] El agente es visible como guía, no como widget escondido.
- [ ] Contraste AA+ en texto.
- [ ] Test unicidad: no se confunde con Nequi/Nubank al quitar logo.
- [ ] Anti-territorio del concepto creativo respetado.

## Siguiente

Cuando se exporte el design system: archivar en `docs/brand/design-system/` y PORT a tokens de la app (Fase 0 scaffold).
