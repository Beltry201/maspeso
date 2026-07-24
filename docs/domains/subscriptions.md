# Servicios y suscripciones

**Estado: CERRADA**

## Tesis

Fugas recurrentes visibles. Arriendo/servicios públicos pueden modelarse aquí como `Subscription` de ciclo mensual (label claro), o como Assumption del agente hasta confirmarse.

## Modelo mental

`Subscription`: label, amount, currency, cycle (`monthly|yearly|weekly`), nextCharge?, active.

## Captura mínima

- Las que el usuario recuerde (Netflix, Spotify, gym…).
- Arriendo / internet como fijos grandes — prioridad alta en onboarding.

## Qué hace el agente

- Suma al MoneyPicture.
- Detecta candidatos a cortar ("¿sigues usando X?").
- Anual → muestra equivalente mensual para no engañar.

## Decisiones cerradas

- Cancelar en la app = `active=false`; no integra con el proveedor.
- No scraper de **correos comerciales** para detectar suscripciones (distinto del interceptor de **alertas bancarias** — ver [email-intercept](./email-intercept.md)).

## Aún abiertos

- ¿Separar `Service` (arriendo) de `Subscription` (SaaS)? **No en v1** — mismo modelo, labels distintos.
