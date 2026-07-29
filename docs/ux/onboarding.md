# Onboarding por chat

**Estado: EN CURSO (spec)** · Primera apertura → setup completo vía el hilo Principal.

> No confundir con [`agent-setup.md`](./agent-setup.md): ese doc es setup de Cursor para developers. Este es el onboarding del **usuario final**.

## Tesis

La primera vez que se abre Maspeso, un solo hilo ("Principal") configura todo lo necesario para que la **Foto** y el **agente** funcionen de verdad. No hay wizard de 12 pasos ni formulario CRUD de perfil financiero.

El chat captura; la Foto a la izquierda **se revela en vivo**. Al terminar (o saltar lo opcional), el usuario tiene una foto usable y —si conectó el LLM— la primera recomendación útil.

Alineado con: anti-mega-form ([`principles.md`](./principles.md)), captura mínima ([`../domain-model/03-entity-catalog.md`](../domain-model/03-entity-catalog.md)), KPI de visión (< 5 min a primera recomendación, [`../vision.md`](../vision.md)).

## Criterios de éxito

| Camino | Meta | Qué cuenta como "listo" |
|--------|------|-------------------------|
| **Mínimo** | < 5 min a primera recomendación útil | Ingreso guardado → Foto con libre (o incompleto explícito) → menú / diagnóstico degradado |
| **Completo** | < 12 min | Mínimo + LLM conectado + al menos un extra (meta o movimiento) + diagnóstico auto |

Al graduarse:

- `hasAnyData === true` (hoy: incomes / debts / subscriptions / goals).
- LLM conectado **o** usuario saltó Acto 2 con modo degradado documentado.
- Foto con número de libre **o** mensaje explícito de incompleto (nunca pantalla en blanco sin CTA).

## Detección de primera vez

| | Hoy (código) | Objetivo (spec) |
|--|--------------|-----------------|
| Señal | `!hasAnyData` en `src/lib/money-picture.ts` + chat Principal vacío | Flag lógico `onboardingComplete` (profile o localStorage), no solo "hay ingreso" |
| Boot | `initialOnboarding()` en `src/lib/onboarding.ts` vía `chat-screen.tsx` | Mismos puntos de entrada; actos 0–6 en el FSM / deep links |
| Resume | `localStorage` key `maspeso.agent.flow` | Extender con `onboarding.act` para actos 1–2–4–5 |

`onboardingComplete` es nota de implementación futura; no bloquea esta spec.

---

## Mapa de actos

```mermaid
flowchart TD
  start[Primera apertura] --> act0[Acto0_Bienvenida]
  act0 --> act1[Acto1_Quien_eres]
  act1 --> act2[Acto2_Conectar_LLM]
  act2 --> act3[Acto3_Foto_base]
  act3 --> act4[Acto4_Meta_opcional]
  act4 --> act5[Acto5_Movimiento_opcional]
  act5 --> act6[Acto6_Graduacion]
  act6 --> done[Foto_viva_y_menu]

  act2 -->|Saltar_LLM| act3
  act4 -->|No_por_ahora| act5
  act5 -->|Saltar_todo| act6
  act5 --> branchImport[Import_extracto]
  act5 --> branchEmail[Email_intercept]
  branchImport --> act6
  branchEmail --> act6
```

### Acto 0 — Bienvenida (~30 s)

| | |
|--|--|
| **Objetivo** | Bajar ansiedad; dejar claro que es conversación, no formulario |
| **UI** | App abre en Foto vacía + chat dockeado; rail visible pero secundario. La Foto vacía es el escenario: se llena en vivo (ver [Capa UX §1](#1-escenografía-la-foto-se-revela-en-vivo)) |
| **Copy ancla** | *"Hola. Vamos a armar tu foto con lo mínimo — sin formularios eternos."* (ya en código) |
| **Skippable** | No |

### Acto 1 — Quién eres (1–2 min)

| | |
|--|--|
| **Objetivo** | Personalizar tono del agente; **no** captura financiera |
| **Datos** | `profile.displayName`; opcional `age`, `activity`, `intention`, `agentTone` (Settings → Tú) |
| **Preguntas** | 1) ¿Cómo te llamo? · 2) ¿Qué tono prefieres? (chips: directo / más suave) · 3) ¿Qué quieres lograr con tu plata? (intention, una frase) |
| **Skippable** | Sí — *"Lo afinamos después en Ajustes → Tú"* |
| **Gap vs hoy** | No implementado en onboarding |

### Acto 2 — Conectar el agente (2–3 min)

| | |
|--|--|
| **Objetivo** | Habilitar diagnóstico, preguntas libres, imports inteligentes |
| **Datos** | Provider + API key en Conexiones — [ADR 002](../decisions/002-llm-openai-compatible.md) |
| **UX** | Chat explica *qué es* una API key + bloque `setup_guide` con links a crear key (xAI / Anthropic / OpenAI). CTA **Conectar ahora** abre Conexiones. Tras guardar: auto-avanza. |
| **Skippable** | Sí, con consecuencia: *"Puedo armar tu foto base sin IA; el diagnóstico y los extractos inteligentes quedan para cuando conectes."* |
| **Gap vs hoy** | — |

### Acto 3 — Foto base (3–5 min) — **parcialmente implementado**

FSM actual en `src/lib/onboarding.ts`:

| Paso | Captura | Requerido | Skip |
|------|---------|-----------|------|
| Ingreso monto | `IncomeStream.amount` | **Sí** | — |
| Frecuencia | `frequency` (chips) | **Sí** | — |
| Deuda | Hasta **3** deudas: label + balance + min opcional; si `credit_card`, `dueDay` opcional; luego "¿otra deuda o tarjeta?" | No | "No por ahora" / "No, seguimos" |
| Arriendo | Subscription "Arriendo" | No | Skip / "No pago arriendo" |
| Suscripciones | loop digital | No | "Ninguna" / skip |
| Liquidez | `profile.cashOnHand` | No | "Saltar" |

**Visual en chat:** tras ingreso / deuda / arriendo / suscripción, el FSM emite `meta.blocks` con `foto_build` (tabla + barra libre). En Acto 2 y correo (Acto 5) emite `setup_guide` (`llm_key` / `email_app_password`) con links a crear key o contraseña de aplicación.

**Reglas:**

- Escritura **directa** al ledger (sin `proposeChange`) para funcionar sin LLM.
- Si Acto 2 completó LLM, el agente puede reformular en prosa; el FSM sigue siendo la fuente de verdad.
- Moneda del ingreso: COP por defecto; USD/MXN si el usuario lo dice (alinear con multi-divisa Fase 4).

### Acto 4 — Meta opcional (1–2 min)

| | |
|--|--|
| **Objetivo** | Primera meta hero si hay intención clara |
| **Datos** | `Goal`: title, targetAmount, deadline opcional |
| **Pregunta** | *"¿Hay algo concreto que quieras juntar? (ej. colchón, viaje, laptop)"* |
| **Skippable** | Sí — chip "Después" |
| **Gap vs hoy** | Meta solo vía menú chip `new_goal` (LLM), no en flujo scripted |

### Acto 5 — Movimiento opcional (2–8 min)

No bloquea graduación.

| Rama | Cuándo ofrecer | Qué configura | Spec |
|------|----------------|---------------|------|
| **A — Import extracto** | Tiene Excel/CSV/PDF histórico | Cuenta → instrumento → batch | [`../domains/imports.md`](../domains/imports.md) |
| **B — Email intercept** | Recibe alertas Bancolombia/Nequi | IMAP + regla Mail + mailbox→instrumento | [`../domains/email-intercept.md`](../domains/email-intercept.md) |
| **C — Manual** | No quiere integrar ahora | Nada; Movimiento vacío con CTAs | [`interaction-rules.md`](./interaction-rules.md) |

Copy de privacidad (rama B): *"Tu correo no sale de tu Mac. Solo leemos la carpeta que tú filtras."*

Chips: **Traer un extracto** · **Conectar correo del banco** · **Lo hago manual por ahora**

**Gap vs hoy:** integraciones solo en Settings / modal Import; sin puente desde onboarding.

### Acto 6 — Graduación (~1 min)

| | |
|--|--|
| **Objetivo** | Cerrar onboarding; entregar valor inmediato |
| **Acciones** | 1) Refrescar Foto (`onLedgerChanged`) · 2) *"Tu foto base ya está"* · 3) Si hay LLM → auto **Diagnóstico** (seed `diagnose`) · 4) Chip **"Ver mi foto"** cierra el panel del agente |
| **Estado terminal** | `step: menu` + flag `onboardingComplete` (futuro) |
| **Gap vs hoy** | Llega a menú sin persona / LLM / meta / integraciones |

---

## Qué queda configurado

| Área | Entidad / config | Acto | Obligatorio |
|------|------------------|------|-------------|
| Persona | `Profile` (Tú) | 1 | No |
| Agente | LLM provider + key | 2 | No (degradado OK) |
| Ingreso | `IncomeStream` | 3 | **Sí** |
| Deudas | `Debt` | 3 | No |
| Arriendo | `Subscription` | 3 | No |
| Suscripciones | `Subscription` | 3 | No |
| Liquidez | `cashOnHand` | 3 | No |
| Meta | `Goal` | 4 | No |
| Histórico | Import batch | 5A | No |
| Tiempo real | Email mailbox | 5B | No |
| Diagnóstico | Primera `Recommendation` | 6 | Si hay LLM |

---

## Principios de diseño

- **Una pregunta a la vez**, con porqué en lenguaje simple (sin APR, TEA, amortización).
- **Chips > texto libre** donde la respuesta es finita (frecuencia, sí/no, tono).
- **Skip honesto** — cada skip declara qué feature queda incompleta y dónde retomarla.
- **No modal dentro de modal** — Conexiones/Import como Sheet desde CTA del chat; el hilo no se pierde.
- **Resume** — flujo interrumpido restaura desde `maspeso.agent.flow`; extender con `onboarding.act` para actos 1–2–4–5.

Tokens de marca: [`design-system.md`](./design-system.md) (crema, primary `#0F6E56`, concepto "la foto clara"). **No** adoptar paletas externas.

---

## Capa UX world-class

Guías de formularios, feedback, animación, onboarding y accesibilidad adaptadas al brand existente.

### 1. Escenografía: la Foto se revela en vivo

El diferencial UX. El chat no es una pantalla aparte: la Foto vacía está **visible a la izquierda** y se **construye dato a dato**.

- Al guardar el ingreso → aparece "libre este mes" con el primer número real. Ese es el **momento aha** y debe ocurrir en el **primer minuto** de captura.
- Cada entidad guardada (deuda, arriendo, suscripción, liquidez, meta) anima **su** bloque: fade + slide 200–280 ms ease-out ([`interaction-rules.md`](./interaction-rules.md)).
- Motion con significado (cause-effect): el dato dicho es el bloque que aparece. Nunca animar bloques que el usuario no tocó.
- `prefers-reduced-motion`: aparecen sin animación; contenido legible de inmediato.
- Peak-end: el cierre fuerte es Acto 6 (Foto completa + primera recomendación), no un "listo, terminaste".

### 2. Orientación y libertad (progreso + skip + back)

- **Progreso discreto**: dots de acto en el header del panel (ej. Perfil · Agente · Foto · Extras). Nunca "Paso 2 de 14".
- **Skip y back siempre como chips**: el usuario no queda atrapado. Escape / "Cancelar" sale de la rama (extender `cancelAdjust` a actos).
- **Skip con consecuencia + camino de vuelta**: *"Sin liquidez no puedo estimar runway. Cuando quieras: chip Liquidez en el menú."*
- **Tarjeta "Termina tu setup"** en la Foto si saltó actos (LLM, liquidez, meta) — progressive disclosure, no nag. Desaparece al completar.

### 3. Feedback por dato (confirm + undo)

Cada escritura al ledger:

1. **Eco inmediato**: *"Listo: ingreso $2.500.000/mes."* — nunca guardar en silencio.
2. **Undo inline**: chip "Corregir" en el mismo mensaje — reabre solo ese paso.
3. **Error cerca del problema**: ejemplo + recuperación (*"No te entendí el monto. Escríbelo como 2.500.000 o 2,5 millones"*). Al **2.º intento fallido**, chips de rangos como salida (sin loop de error).

### 4. Input y captura

- Chips para toda respuesta finita; stagger de entrada 30–50 ms; targets ≥ 36 px (desktop).
- Monto: `inputmode="numeric"` + formateo en vivo (miles + affix de moneda, `tabular-nums`). El placeholder es ejemplo; el mensaje del agente es el label.
- Una pregunta por bubble.
- Composer **nunca bloqueado** por typing indicator ni animaciones.

### 5. Tiempos de respuesta y estados

| Situación | Presupuesto | UI |
|-----------|-------------|-----|
| Respuesta scripted (FSM) | < 100 ms percibido | Directa; sin spinner |
| Turno LLM (ping Acto 2, diagnóstico Acto 6) | > 300 ms | Typing indicator en el hilo; nunca spinner de página |
| Verificación de key (Acto 2) | 2–5 s | Loading + disabled; éxito = check inline; fallo = causa + reintentar |
| Import / IMAP (Acto 5) | variable | Sheet; el chat retoma al cerrar |

### 6. Deep links sin perder el hilo (Actos 2 y 5)

- Conexiones / Import / Email como **Sheet encima del chat** (un modal a la vez; Escape cierra).
- Al cerrar, el chat **reacciona**: *"Vi que guardaste tu key — probemos"* / *"Quedó el correo conectado."*
- Si cierra sin completar: reintentar o saltar, sin culpa (*"Sin afán. ¿Lo dejamos para después?"*).

### 7. Accesibilidad (AA mínimo)

- Mensajes nuevos del agente → `aria-live="polite"`; errores de captura → `role="alert"`.
- Keyboard-first: Enter envía, Tab recorre chips, Escape cancela rama; `focus-visible` en chips y CTAs.
- Contraste AA+ con tokens existentes; disabled = opacity + `cursor-not-allowed` + semántica.
- Iconos Lucide; **no** emojis como iconos estructurales.

### 8. Instrumentación (funnel)

Analytics local (Settings → Feedback):

| Métrica | Evento |
|---------|--------|
| Tiempo por acto | `onboarding_act_started` / `_completed` |
| Drop-off | último `step` antes de abandonar |
| Skips | `onboarding_act_skipped` + cuál |
| Momento aha | timestamp del primer "libre este mes" visible |
| Graduación | `onboarding_completed` + duración + actos completados |

Si la mediana del camino mínimo supera 5 min, el funnel indica dónde recortar.

### 9. Checklist de aceptación UX

- [ ] Momento aha (primer número en la Foto) en < 60 s de iniciada la captura
- [ ] Todo paso tiene Skip o Back como chip; ningún estado atrapado
- [ ] Todo dato guardado tiene eco + Corregir inline
- [ ] Todo error de parse tiene ejemplo + salida por chips al 2.º intento
- [ ] Progreso por actos visible; nunca contador granular de pasos
- [ ] Sheets no rompen el hilo; el chat reacciona al volver
- [ ] `prefers-reduced-motion`, `aria-live`, focus-visible, contraste AA verificados
- [ ] Composer nunca bloqueado por animaciones ni typing indicator
- [ ] Copy sin jerga, sin culpa, con porqué en cada pregunta
- [ ] Funnel instrumentado de punta a punta

---

## Motor conversacional (implementación futura)

Estrategia **híbrida**:

| Acto | Motor | Razón |
|------|-------|-------|
| 0, 3 | Scripted FSM (`advanceOnboarding`) | Offline, rápido, determinista |
| 1, 4 | Scripted corto o LLM + `proposeChange` | Pocos campos |
| 2, 5, 6 | Scripted + deep link UI + LLM | Keys/IMAP fuera del chat; verificación LLM al final |
| Post-graduación | LLM (`sendTurn`) | Menú actual |

Código de referencia hoy:

| Pieza | Path |
|-------|------|
| FSM + boot messages | `src/lib/onboarding.ts` |
| Routing chat / seeds | `src/components/chat-screen.tsx` |
| `hasAnyData` | `src/lib/money-picture.ts` |
| Mutaciones LLM (confirm) | `src/lib/agent/mutations.ts` |
| Settings / Conexiones | `src/components/settings-panel.tsx` |

---

## Brechas código vs spec

| Brecha | Archivos afectados (futuro) |
|--------|----------------------------|
| Actos 1, 2, 4, 5, 6 ausentes | `onboarding.ts`, `chat-screen.tsx` |
| Sin `onboardingComplete` | profile migration o localStorage |
| Deep link Settings tab desde chat | `App.tsx`, `settings-panel.tsx` |
| Moneda ingreso en FSM | `onboarding.ts`, `parse-amount.ts` |
| Graduación con diagnóstico auto | `chat-screen.tsx` (`SEEDED_PROMPTS`) |
| Foto no anima el bloque recién guardado | `foto-view.tsx`, `App.tsx` (`onLedgerChanged`) |
| Sin indicador de progreso por actos | `chat-screen.tsx` |
| Sin "Corregir" inline tras guardar | `onboarding.ts` |
| Error de parse sin ejemplo ni chips al 2.º intento | `onboarding.ts` |
| Sin tarjeta "Termina tu setup" en la Foto | `foto-view.tsx` |
| Chat no reacciona al cerrar Sheet Conexiones/Import | `App.tsx`, `chat-screen.tsx` |
| Funnel de onboarding sin eventos | analytics local |

---

## Fuera de alcance de esta spec

- Implementación de UI / FSM / migraciones (backlog = tabla de brechas).
- Keychain para API keys (diferido en ADR 002).
- Rediseño visual general del chat fuera del onboarding.

## Referencias

| Doc | Rol |
|-----|-----|
| [`principles.md`](./principles.md) | Anti-mega-form, velocidad |
| [`interaction-rules.md`](./interaction-rules.md) | Motion, sheets, loading |
| [`design-system.md`](./design-system.md) | Tokens |
| [`../domains/master-agent.md`](../domains/master-agent.md) | Contrato del agente |
| [`../domains/money-picture.md`](../domains/money-picture.md) | Qué hace útil la Foto |
| [`../domains/imports.md`](../domains/imports.md) | Rama 5A |
| [`../domains/email-intercept.md`](../domains/email-intercept.md) | Rama 5B |
| [`../roadmap.md`](../roadmap.md) | Fase 1 (onboarding scripted cerrado) + siguiente |
| [`../vision.md`](../vision.md) | KPI < 5 min |
