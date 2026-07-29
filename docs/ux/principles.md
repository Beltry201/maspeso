# UX — Principios del producto

La UX es **crítica**. En finanzas personales para usuarios con ansiedad y baja literacia, la interfaz no es decoración: es el mecanismo que baja amenaza, da claridad y deja que el agente haga el trabajo experto.

## Naturaleza de la experiencia

| Eje | Qué siente el usuario | Implicación de UI |
|-----|----------------------|-------------------|
| Calma | "No me van a regañar" | Sin alarmismo, sin rojo decorativo, ritmo sereno |
| Claridad | "¿Me alcanza? ¿Qué sigue?" | Un número hero; una job por pantalla |
| Control | "Yo decido; el agente explica" | Recomendaciones con "¿por qué?"; editar siempre posible |
| Privacidad | "Mi plata no se va a la nube sin razón" | Local-first visible en copy suave |
| Velocidad | Primer insight en minutos | Onboarding conversacional corto — roadmap: [`onboarding.md`](./onboarding.md) |
| Progreso | "Estoy mejor que el mes pasado" | Metas y runway; cero gamificación vacía |

## Una job por pantalla

Cada vista tiene **un propósito**, un headline mental y una acción primaria.

| Pantalla | Job |
|----------|-----|
| Landing (Inicio) | **Hablar + contexto mínimo**: composer al agente; qué pagar, qué aportar, briefing y tendencia |
| Foto del dinero | **Situación + briefing**: entender ahora y saber qué mover primero |
| Movimiento | Ver cómo entra y sale la plata en los extractos |
| Plan de pagos | **Cuánto pago a cada deuda y cuándo quedo libre** (ataque + countdown) |
| Calendario | **Ver el mes de pagos**: corte→pago, vencimientos y qué ya salió |
| Obligaciones | Ver deudas y suscripciones; marcar al día este periodo (con fecha real) |
| Ingresos | Registrar y editar lo que entra (salario, proyectos, rentas) |
| Shell / Ajustes | Preferencias, conexiones, perfil, privacidad |
| Agente | Obtener prioridad / plan / registrar con ayuda |
| Metas | Trabajar las metas a fondo (aportar, ajustar plan) |
| Edición puntual | Corregir un hecho que el agente pidió |

La Landing es el **home** al abrir la app: saludo + composer (envía al Chat completo) + bloques de valor (pagar, aportar a metas, firma del agente, tendencia neta). Sin hero de “libre”, runway, liquidez ni calendario anual — eso vive en la Foto.

La Foto es una **composición con jerarquía**, no un dashboard: ancla numérica (libre) + briefing del agente (firma) + bloques de apoyo (lo que entra, liquidez, orden de pago, visuales, todas las metas, acciones rápidas). "Lo que entra este mes" lista streams del plan y enlaza a Ingresos; "Para pagar este mes" lista solo las **pendientes** del mes en orden de ataque y enlaza a Obligaciones; la línea “a este ritmo” enlaza a Plan; las metas se listan todas pero el trabajo profundo sigue en Metas.

Evitar dashboards-de-marketing con 6 KPI cards iguales en el primer viewport: los bloques tienen ritmo desigual y cada uno acciona.

**Shell:** rail de navegación a la izquierda (logo → Landing · Foto · Movimiento · Metas · Plan · Calendario); el agente se dockea a la derecha en desktop y **reflowea** el canvas — nunca lo tapa con overlay. En ventana estrecha el agente vuelve a Sheet. Import y Ajustes son acciones secundarias del rail, no destinos. El canvas de Landing, Foto y Calendario son **anchos** (`max-w-6xl`); las vistas de lectura siguen estrechas (`max-w-2xl`). Atajos: ⌘1–5 rail (Foto…Calendario), ⌘6 Obligaciones, ⌘7 Ingresos; logo / Inicio sin atajo numérico.

Ajustes (Sheet, `⌘,`): General (tema, idioma, versión) · Tú (perfil + carta al agente) · Conexiones · Integraciones · Feedback · Zona de peligro. Conexiones ya no es destino propio.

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
| Landing | Calmado, composer como ancla; insights debajo sin competir |
| Foto del dinero | Sereno, números grandes, poco texto |
| Plan de pagos | Esperanza calmada; countdown + asignación clara |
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
