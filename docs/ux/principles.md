# UX — Principios del producto

La UX es **crítica**. En finanzas personales para usuarios con ansiedad y baja literacia, la interfaz no es decoración: es el mecanismo que baja amenaza, da claridad y deja que el agente haga el trabajo experto.

## Naturaleza de la experiencia

| Eje | Qué siente el usuario | Implicación de UI |
|-----|----------------------|-------------------|
| Calma | "No me van a regañar" | Sin alarmismo, sin rojo decorativo, ritmo sereno |
| Claridad | "¿Me alcanza? ¿Qué sigue?" | Un número hero; una job por pantalla |
| Control | "Yo decido; el agente explica" | Recomendaciones con "¿por qué?"; editar siempre posible |
| Privacidad | "Mi plata no se va a la nube sin razón" | Local-first visible en copy suave |
| Velocidad | Primer insight en minutos | Onboarding conversacional corto |
| Progreso | "Estoy mejor que el mes pasado" | Metas y runway; cero gamificación vacía |

## Una job por pantalla

Cada vista tiene **un propósito**, un headline mental y una acción primaria.

| Pantalla | Job |
|----------|-----|
| Foto del dinero | Entender la situación ahora |
| Movimiento | Ver cómo entra y sale la plata en los extractos |
| Obligaciones | Ver deudas y suscripciones; marcar al día este mes |
| Agente | Obtener prioridad / plan / registrar con ayuda |
| Metas | Ver avance hacia algo concreto |
| Edición puntual | Corregir un hecho que el agente pidió |

En la foto, “Próximas obligaciones” es el acceso a la sección; el preview solo lista las **pendientes** del mes (no marcadas como pagadas ni actualizadas).

Evitar dashboards-de-marketing con 6 KPI cards en el primer viewport.

**Shell:** rail de navegación a la izquierda (Foto · Movimiento · Metas); el agente se dockea a la derecha en desktop y **reflowea** el canvas — nunca lo tapa con overlay. En ventana estrecha el agente vuelve a Sheet. Import y Conexiones son acciones secundarias del rail, no destinos.

## Anti-mega-form

- No hay "completa tu perfil financiero" de 20 campos.
- El agente pide **un dato a la vez** cuando lo necesita, con razón.
- Los dominios (deudas, suscripciones…) no son pestañas CRUD obligatorias; son datos que el agente usa.

## No reinventar la rueda de UI

- Sistema base previsto: **shadcn/ui + Radix + Tailwind** (tokens semánticos del brand).
- Componer primitivos existentes; no inventar botones/dialogs a mano.
- Reglas de interacción: [interaction-rules.md](./interaction-rules.md).

## Tono de superficies

| Superficie | Tono |
|------------|------|
| Foto del dinero | Sereno, números grandes, poco texto |
| Chat agente | Humano, Sage+Caregiver (brief) |
| Metas | Esperanzado contenido; progreso real |
| Settings / privacidad | Sobrio, claro |

## Anti-patrones (prohibidos)

- Cards decorativas / stat strips que no accionan
- Jerga (APR, TEA, amortización) en UI primaria
- Culpa, miedo, urgencia falsa
- Confetti por abrir la app
- Colores hardcodeados (`bg-green-500`) en vez de tokens
- Modales anidados sin escape
- Cursor `default` en botones clickeables
- Scroll horizontal de ventana

## Relación con marca

Concepto **La foto clara** ([`docs/brand/02-creative-concept.md`](../brand/02-creative-concept.md)): nitidez > densidad.
