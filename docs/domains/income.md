# Ingresos — salario y variables

**Estado: CERRADA**

## Tesis

Modelar **qué entra y con qué certeza**, no un historial de nómina. Salario, freelance/proyectos, activos y extras conviven como N `IncomeStream`.

## Modelo mental

| `kind` | Copy UI | Ejemplo |
|--------|---------|---------|
| `salary` | Salario / nómina | Quincena o mensual |
| `freelance` | Proyectos / freelance | Retainer o proyectos |
| `assets` | Activos / rentas | Arriendo cobrado, dividendos simples |
| `bonus` | Bonos / extras | Prima, aguinaldo |
| `other` | Otro | Fallback |

| `certainty` | Copy UI | En Libre |
|-------------|---------|----------|
| `certain` | Fijo | Sí |
| `likely` | Bastante seguro | Sí |
| `variable` | Variable | No (upside) |

Frecuencia: `monthly | biweekly | weekly | irregular` (`irregular` → 0 en mensualización).

## Captura mínima

- Label + kind + monto que "te llega" (neto mental OK).
- Moneda (COP/USD/MXN).
- Cada cuánto + certeza + día del mes en que entra (`dueDay`, opcional, 1–31).
- UI: vista **Ingresos** (espejo de Obligaciones); Foto muestra “Lo que entra este mes”.
- El agente puede crear/editar/archivar streams (`create_income` / `update_income` / `archive_income`).

## Qué hace el agente

- Usa ingresos `certain`+`likely` para MoneyPicture; marca `variable` como upside, no como base.
- Si hay USD/MXN, convierte con tasa vigente y lo declara.

## Relación con “sale”

- **Sale (plan / Foto):** deudas + suscripciones → Obligaciones.
- **Sale (real / Movimiento):** extractos (`ledger_entry`). No mezclar con streams de ingreso.

## Decisiones cerradas

- Un usuario puede tener N `IncomeStream`.
- No hay módulo de "empleador" ni deducciones fiscales en v1.
- Por cobrar sigue en [receivables.md](./receivables.md), no como stream.

## Aún abiertos

- ¿Separar bruto vs neto? **No en v1** — usamos el monto que el usuario dice que le llega.
