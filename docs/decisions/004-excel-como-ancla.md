# ADR 004: El Excel de presupuesto como ancla de producto

## Estado

Aceptado

## Contexto

Benchmark contra una plantilla comercial de finanzas personales ("plantilla finanzas personales.xlsx", 16 hojas, origen Google Sheets): configuración de categorías, 12 hojas de mes con presupuesto vs actual + log de transacciones, hoja Deudas con simulación de amortización (Avalancha / Bola de Nieve) y hoja Ahorros con fondos a fecha.

El Excel "hace exactamente lo que uno espera" no por sus features sino por su **contrato**:

| Fortaleza del Excel | Por qué funciona |
|---------------------|------------------|
| Un solo modelo mental | Todo es "planeé X, pasó Y, mira la diferencia" |
| El mes como ritual | Una hoja por mes: abrir, presupuestar, registrar, cerrar con notas |
| El número emocional | "¡Libre de deudas en [fecha]!" — esfuerzo convertido en esperanza con fecha |
| Cero ambigüedad | 6 grupos fijos; no promete nada más |

Maspeso ya supera al Excel en captura (imports vs teclear cada peso), diagnóstico (agente vs celdas mudas), multi-divisa, runway y liquidez real. El riesgo no es de funciones: es de **legibilidad del modelo mental** — el plan (ingresos + obligaciones) y el real (extractos) viven separados y nunca se confrontan, y el producto es estado continuo sin pulso mensual.

## Decisión

Copiar el contrato del Excel, no sus features. Tres amarres:

| # | Amarre | Qué es | Qué NO es |
|---|--------|--------|-----------|
| 1 | **Plan vs real mensual** | Un bloque (Movimiento o Foto) con 3 números del mes: entró vs esperado · salió vs obligaciones · libre plan vs libre real. La desviación la comenta el agente. Los datos ya existen; solo falta confrontarlos | Matriz de presupuesto por categoría (mega-form prohibido) |
| 2 | **Fecha "libre de deudas"** | Una línea en Foto: "a este ritmo…". La vista **Plan** reparte lo libre (avalanche, modos vivo/fijo) y proyecta la fecha *con estrategia* — ver [payment-plan](../domains/payment-plan.md) | Simulador de amortización / matriz Excel (sigue fuera) |
| 3 | **Cierre de mes del agente** | Ritual al cambiar de mes: el briefing resume qué pasó vs plan, desviaciones y ajuste sugerido. Reemplaza las "notas del mes" del Excel y le da pulso al producto | Reporte contable ni notificación alarmista; tono según [ux/principles](../ux/principles.md) |

El test de legibilidad ya existe como "una job por pantalla" ([ux/principles](../ux/principles.md)); este ADR lo refuerza: **todo lo que no responda la pregunta de su vista, sale de esa vista.**

| Vista | Pregunta que responde | Equivalente en el Excel |
|-------|----------------------|-------------------------|
| Foto | ¿Me alcanza y qué muevo primero? | RESULTADO + falta por presupuestar |
| Movimiento | ¿A dónde se fue la plata? (y ¿cómo vs el plan?) | Transacciones + a dónde va mi dinero |
| Plan | ¿Cuánto pago a cada deuda y cuándo quedo libre? | Hoja Deudas (ataque, no matriz) |
| Obligaciones | ¿Qué pago este mes y ya lo marqué? | Calendario de facturas |
| Ingresos | ¿Qué entra y qué tan seguro? | Sección Ingresos del mes |
| Metas | ¿Cuánto aporto y cuándo llego? | Hoja Ahorros |

## Qué NO se copia del Excel

| Feature del Excel | Por qué no |
|-------------------|-----------|
| Matriz de presupuesto por categoría (~40 celdas/mes) | Mega-form; contra [product-boundaries](../product-boundaries.md) |
| Registro manual de cada transacción | Los imports lo resuelven mejor |
| Grupo Inversiones | Fuera de v1 explícitamente |
| Checklist de metas del año | Las metas cuantificadas con plan ya lo superan |

## Consecuencias

- El amarre 1 toca Movimiento/Foto y necesita mensualizar streams y obligaciones contra `ledger_entry` del mes; sin migración nueva prevista.
- El amarre 2 es una derivación del agente (tool de lectura + cálculo); si faltan tasas, la línea dice qué falta en vez de inventar.
- El amarre 3 se monta sobre el cache del briefing (`foto_briefing`): un trigger adicional por cambio de mes.
- Orden sugerido: 2 (costo bajo, payoff alto) → 1 → 3.

## No decide

- Techo de gasto variable del mes (UN número propuesto por el agente desde el histórico). Queda abierto; si algún día entra, jamás como matriz de categorías.
- Diseño de UI concreto de cada amarre (bloque, copy, posición) — se decide al implementar, bajo [ux/principles](../ux/principles.md).
