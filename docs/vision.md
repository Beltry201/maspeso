# Visión del producto

App de escritorio **personal** de presupuesto y metas financieras para jóvenes (18–32) en Colombia. La inteligencia vive en un **agente maestro** experto en finanzas personales; la UI es mínima y en calma.

## Qué debe lograr una app de finanzas exitosa (para este usuario)

1. **Claridad inmediata** — responder "¿me alcanza?", "¿qué pago primero?", "¿cómo voy con mi meta?" sin que el usuario estudie finanzas.
2. **Captura sin fricción** — pocos datos al inicio; el agente pregunta lo que falta solo cuando una recomendación lo necesita.
3. **Priorización experta** — orden de ataque de deudas, detección de fugas (suscripciones), colchón de emergencia; con el porqué explicado en simple.
4. **Confianza por privacidad** — datos financieros locales, en la máquina del usuario. Nada de "conecta tu banco" en v1.
5. **Progreso visible** — metas que avanzan, runway que crece; el sistema celebra progreso real, no abre-la-app gamification.
6. **Multi-divisa sin confusión** — posición consolidada en COP; USD y MXN visibles en su moneda original con tasa y fecha.

## Roles

| Rol | Descripción |
|-----|-------------|
| **Usuario** | Registra lo mínimo (ingresos, deudas, suscripciones, metas), conversa con el agente, decide. No sabe de finanzas y no tiene que saber. |
| **Agente maestro** | Experto en finanzas personales: diagnostica, prioriza, arma plan hacia metas, traduce jerga, pregunta lo que falta. Es el producto. |

No hay más roles. Sin admin, sin multi-usuario, sin "asesor humano" en v1.

## Modelo causal

```
Usuario entra con caos financiero (deudas + suscripciones + ingresos irregulares)
  → captura mínima (lo que sabe de memoria: salario, deudas grandes, arriendo)
  → el agente construye la foto del dinero (runway, libre, obligaciones)
  → diagnostica y prioriza ("esta tarjeta primero, esta suscripción sobra")
  → el usuario actúa y registra el resultado
  → la foto mejora → el agente ajusta el plan → la meta avanza
```

El loop es: **foto → diagnóstico → acción → foto mejor**. Si el usuario no entiende el diagnóstico, el loop se rompe: por eso cero jerga.

## Tesis anti-mega-form

- **Anti-éxito:** un dashboard tipo Excel con 40 campos, pestañas por cada tipo de dato y jerga (APR, amortización, TEA) como UI primaria.
- La app tiene **pocas pantallas**: foto del dinero, conversación/acciones con el agente, metas, y edición puntual cuando el agente lo pide.
- Cada dominio (deudas, suscripciones, por cobrar…) existe como **concepto que el agente usa**, no como formulario CRUD que el usuario debe administrar.

## Oferta por fases

| Fase | Oferta | Nota |
|------|--------|------|
| **v1 (base)** | Foto del dinero + agente (diagnóstico, prioridades) + metas + multi-divisa manual | Todo local; registro manual asistido por el agente |
| **En curso / spec** | Import de extractos, interceptor email, **alertas y recordatorios locales** (pagos, saldo, obligaciones) | OS Notification Center; sin push cloud. Ver [notifications](domains/notifications.md) · [ADR 006](decisions/006-local-notifications.md) |
| **Posterior** | Escenarios ("¿y si me voy del país?") | Sin open banking hasta que exista demanda real y regulación clara |

## Cómo se mide el éxito

- El usuario responde correctamente "¿me alcanza este mes?" en < 10 segundos dentro de la app.
- Tiempo de onboarding a primera recomendación útil: < 5 minutos.
- Retención mensual: el usuario vuelve porque el plan cambia con su realidad, no por notificaciones de culpa. Las alertas locales son accionables y sobrias ([notifications](domains/notifications.md)), nunca de culpa.

Detalle de dominio: [`docs/domains/`](domains/) · Límites: [`product-boundaries.md`](product-boundaries.md)
