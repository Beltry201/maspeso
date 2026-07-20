# Money picture — foto del dinero

**Estado: CERRADA** · Pantalla primaria del producto.

## Tesis

El usuario abre la app y en **una mirada** entiende: ¿me alcanza?, ¿cuánto tengo libre?, ¿qué viene? Sin dashboard de 12 KPIs.

## Modelo mental

```
Ingresos del periodo
− Obligaciones del periodo (deudas mínimas + suscripciones + fijos)
− Aportes a metas ya comprometidos
= Libre este periodo

Liquidez declarada / gasto esencial mensual ≈ Runway (meses)
```

## Captura mínima

Para una foto útil hace falta al menos: un ingreso, liquidez opcional (`cashOnHand`), y las obligaciones que el usuario recuerde. Si falta liquidez → runway = "aún no sé; dime cuánto tienes a mano".

## Qué hace el agente

- Explica la foto en una frase.
- Señala la próxima presión (pago grande).
- Invita a completar el hueco que más mueve el número.

## UX

| Elemento | Regla |
|----------|-------|
| Hero | Un número: libre (COP) o runway |
| Secundario | Próximas 3 obligaciones |
| CTA | "Hablar con el agente" / acción sugerida |
| Multi-divisa | Equivalente COP; desglose opcional |

## Decisiones cerradas

- MoneyPicture es **derivado**, no ledger.
- Primer viewport ≠ lista de todas las entidades.

## Aún abiertos

- ¿Mostrar libre o runway como hero por defecto? Preferencia: **libre** si hay ingresos del periodo; si no, runway o "completa ingreso".
