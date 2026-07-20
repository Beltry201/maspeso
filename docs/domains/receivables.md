# Por cobrar

**Estado: CERRADA**

## Tesis

Dinero **esperado que aún no es caja**. No es facturación freelance completa: es "me deben X".

## Modelo mental

`Receivable`: monto + moneda + dueDate? + status (`open|paid|written_off`) + label/counterparty opcional.

## Captura mínima

- Cuánto y en qué moneda.
- De quién / por qué (label).
- Cuándo esperas cobarlo (si lo sabes).

## Qué hace el agente

- **No** cuenta por cobrar como liquidez hasta `paid`.
- Puede mostrar "si te pagan, tu libre sube a…".
- Recuerda follow-up suave si `dueDate` pasó.

## Decisiones cerradas

- Fuera: invoicing, IVA, estados de cuenta clientes.
- Marcar pagado → opcionalmente sugerir subir `cashOnHand` o registrar ingreso puntual.

## Aún abiertos

- ¿Ingreso puntual al marcar paid o solo cashOnHand? Preferencia: preguntar al usuario vía agente.
