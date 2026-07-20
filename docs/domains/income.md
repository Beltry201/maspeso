# Ingresos — salario y variables

**Estado: CERRADA**

## Tesis

Modelar **qué entra y con qué certeza**, no un historial de nómina. Salario fijo y freelances conviven.

## Modelo mental

| Tipo | `certainty` | Ejemplo |
|------|-------------|---------|
| Salario / nómina | `fixed` | Quincena o mensual |
| Recurrente probable | `likely` | Retainer freelance |
| Irregular | `uncertain` | Proyectos / propinas |

Frecuencia: `monthly | biweekly | weekly | irregular`.

## Captura mínima

- Monto que "te llega" (neto mental del usuario está OK).
- Moneda (COP/USD/MXN).
- Cada cuánto.
- El agente puede preguntar: "¿es fijo o varía?"

## Qué hace el agente

- Usa ingresos `fixed`+`likely` para MoneyPicture; marca `uncertain` como upside, no como base.
- Si hay USD/MXN, convierte con tasa vigente y lo declara.

## Decisiones cerradas

- Un usuario puede tener N `IncomeStream`.
- No hay módulo de "empleador" ni deducciones fiscales en v1.

## Aún abiertos

- ¿Separar bruto vs neto? **No en v1** — usamos el monto que el usuario dice que le llega.
