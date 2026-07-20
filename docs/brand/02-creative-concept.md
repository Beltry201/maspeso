# Fase 2 — Concepto creativo

**Estado: CERRADA** · Valida contra [`00-psychographic-dossier.md`](./00-psychographic-dossier.md) y [`01-strategic-brief.md`](./01-strategic-brief.md).

---

## Concepto: **La foto clara**

> Antes de decidir, se ve. Maspeso enfoca el desorden hasta que el dinero cabe en una mirada — y una recomendación.

**Metáfora visual:** enfoque / profundidad de campo. El fondo (ruido de apps, deudas, suscripciones) se suaviza; el sujeto (libre este mes, próxima prioridad, meta) queda nítido. No es "magia de riqueza"; es **nitidez**.

### Racional

| Elección | Claim de origen |
|----------|-----------------|
| Foto / enfoque (no cohete, no alcancía, no gráfico de velas) | Claridad > datos [brief]; ansiedad evita dashboards densos [D7][K1] |
| Un sujeto nítido | Una job por pantalla; anti-mega-form |
| Sin iconografía de "rico rápido" | Whitespace vs fintech gamificada [M5]; metas cercanas [D9] |

## Dirección de mood

**"Mesa de trabajo al final de la tarde."** Luz lateral suave, superficie limpia, un cuaderno abierto y un monitor apagado al fondo. Profesional joven, no startup neon. Calma productiva.

- **Sí:** espacios reales (escritorio, café de barrio, ventana), tipografía legible, números grandes, aire.
- **No:** confetti, cryptoglow, stock de "joven con laptop y pulgar arriba", gradientes púrpura-IA.

## Territorio cromático

Paleta **"graphite & signal"** — neutro frío-cálido equilibrado, acento de señal (no púrpura fintech, no terracota genérico AI-cream).

| Rol semántico | Nombre | Punto de partida | Uso |
|---------------|--------|------------------|-----|
| Fondo | `papel` | `#F3F1EC` | Fondos app (cálido muy suave, no cream marketing) |
| Superficie | `cartón` | `#E8E4DC` | Paneles, inputs |
| Texto | `tinta` | `#1C1B19` | Texto primario |
| Texto secundario | `humo` | `#5C5954` | Meta, ayudas |
| Identidad / CTA | `señal` | `#0F6E56` | Primario, progreso (verde-teal oscuro, no Nequi-neón) |
| Acento secundario | `ámbar` | `#C47F17` | Alertas suaves, "atención" (no peligro) |
| Peligro | `rojo funcional` | `#B42318` | Solo destructivo / mora |
| Positivo dinero | `ingreso` | `#0F6E56` | Mismos tokens que señal cuando es "entra plata" |

**Prohibido:** púrpura Nubank-like como identidad; neón billetera; gradientes azul-violeta IA; terracota-sobre-crema genérico; azul "banco institucional" como héroe.

## Territorio tipográfico

| Rol | Criterios | Candidatos (open source) |
|-----|-----------|--------------------------|
| Display / marca | Sans con carácter geométrico-suave, no serif editorial pesada | **DM Sans** o **Sora** |
| Producto / números | Tabular nums; alta legibilidad | **IBM Plex Sans** (nums excelentes) o DM Sans + `font-variant-numeric: tabular-nums` |

Reglas:

- Cuerpo app ≥ 15–16 px; números hero ≥ 32 px.
- Contraste AA mínimo, AAA objetivo en texto largo [C2].
- Prohibido: Inter/Geist como voz de marca [C3].

## Forma, radio, densidad, motion

- **Radio:** 8–12 px en controles; 16 px en paneles de conversación. Sin `rounded-full` pills decorativas.
- **Densidad:** alta en lista de obligaciones; baja en hero de foto del dinero.
- **Motion:** 200–280 ms ease-out; el agente "escribe"; números no bailan. Celebración solo al completar aporte a meta.
- **Iconografía:** lucide, trazo simple; sin monedas animadas.

## Anti-territorio

1. Gamificación vacía (rachas, badges por abrir la app).
2. Urgencia falsa / countdowns de miedo.
3. Dashboard con 6+ KPI cards en el primer viewport.
4. Jerga (APR, TEA, amortización) en UI primaria.
5. Defaults IA: purple gradients, glassmorphism, Inter hero.
6. Copy culpabilizador ("deberías", "irresponsable").

## Test de unicidad

*"Si quito el logo, ¿sigue siendo Maspeso y no Nequi/Nubank/Excel?"*

Debe pasar: calma + un número claro + presencia del agente guía + cero neon/púrpura. Si parece otra fintech juventud-LATAM, el territorio falló.
