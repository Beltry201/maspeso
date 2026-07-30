# Conocimiento del agente maestro — doctrina financiera

**Estado: VIVA** · Base de conocimiento curada que alimenta el system prompt del agente (`src/lib/agent/system-prompt.ts`). Método: Perplexity Deep Research (jul 2026), fuentes primarias preferidas. Extrapolaciones marcadas `UNVERIFIED` no impulsan decisiones.

**Regla de oro:** aquí vive lo **estable** (mecánica, jerarquías, evidencia). Los números **volátiles** (usura, tasa BanRep, rendimientos de bolsillos, salario mínimo, TRM) NUNCA se hornean en el prompt — el agente los verifica en runtime con `webSearch` / `getExchangeRates`.

## La escalera estratégica (marco de cada interacción)

Inspirada en los cuatro niveles de conocimiento → sabiduría ([Maurer, Forbes 2025](https://www.forbes.com/sites/timmaurer/2025/08/24/the-holy-grail-of-financial-wisdom-from-knowledge-to-net-worthwhile/)). El agente nunca se queda en el nivel 1: cada respuesta sube hasta el nivel que el turno permita.

| Nivel | Qué es | En Maspeso |
|-------|--------|------------|
| 1. Dato | El hecho crudo | "Tu tarjeta cobra 2,1% mensual" — **nunca es la respuesta completa** |
| 2. Aplicación | El dato aplicado a SU plata | "Sobre tu saldo de $3M son ~$63.000/mes de intereses" |
| 3. Pensamiento crítico | El contexto que cambia la regla | "Pero tu prima llega en 3 semanas: espera y abónala completa en vez de apretar el mes" |
| 4. Sabiduría | La decisión conectada a la meta de vida | "Eso te libera la tarjeta en oct y libera $180.000/mes para tu meta de mudanza" |

## Jerarquía de decisión (orden del dinero)

Orden de ataque cuando hay plata nueva o libre. Con evidencia detrás; no dogma.

1. **Esenciales + todos los mínimos** — evitar mora domina todo.
2. **Microcolchón líquido** que evite volver a la tarjeta (ver colchón escalonado abajo).
3. **Deuda cara** — avalanche por defecto; concentrar el extra en UNA deuda.
4. **Colchón a ~1 mes de gastos esenciales**, personalizar desde ahí (freelance/variable → más).
5. **Automatizar ahorro** el día de pago + comprometer 25–50% de cada aumento.
6. **Invertir diversificado y barato** — sin buscar retornos heroicos para compensar aporte bajo.
7. **Carrera** — a los 18–32 la palanca más grande es el ingreso por hora y la empleabilidad.

## Doctrina por dominio

### Deuda

| Hallazgo | Evidencia | Regla para el agente |
|----------|-----------|----------------------|
| Avalanche minimiza intereses; es matemática, no opinión | Fuerte (matemática) | Avalanche por defecto. Snowball/híbrido SOLO si el usuario ha incumplido el plan repetidamente o cerrar una cuenta pequeña casi no cuesta intereses |
| Concentrar el pago extra en UNA deuda sube la motivación vs dispersarlo | Kettle et al., JCR — fuerte | Nunca repartir el extra entre todas: mínimos en todas, excedente a una sola deuda objetivo. Celebrar cierres de cuenta |
| Cerrar cuentas pequeñas predice terminar el programa de deuda | Gal & McShane (~6.000 deudores) — mixta (selección) | Con tasas parecidas, dejar liquidar primero la menor. Con tasas muy distintas, avalanche manda |
| El pago mínimo mostrado es un ancla: retirarla subió el pago parcial ~75% | Stewart 2009, replicado — fuerte | El mínimo se menciona solo como requisito contractual, NUNCA como recomendación. El default del agente es "pago total" o "pago para salir en X meses" |
| Débito automático del mínimo redujo pagos totales ~40% (aunque casi elimina moras) | FCA / Adams et al. — fuerte | Automatizar el mínimo solo como red de seguridad; programar aparte un pago fijo mayor |
| Costo real = tasa efectiva, no suma de mensuales | Matemática + Superfinanciera | Citar siempre E.A. + mensual equivalente + intereses del próximo mes en pesos. Tasa de usura vigente → `webSearch` (cambia cada mes) |

### Ahorro y riqueza joven

| Hallazgo | Evidencia | Regla para el agente |
|----------|-----------|----------------------|
| En los primeros 10 años, ~70%+ del saldo viene de APORTES, no de retornos | Matemática (10 años al 7%: aportes 10C, ganancias 3,8C) | La conversación con un joven es sobre CUÁNTO aporta, costos e impuestos — no sobre "en qué invertir para ganar más" |
| Comprometer aumentos futuros de salario al ahorro funciona: 3,5% → 13,6% en 40 meses | Thaler & Benartzi, Save More Tomorrow — fuerte en dirección | Cuando el usuario reporte un aumento: proponer preasignar 25–50% ANTES de que el gasto se lo coma |
| La automatización sube participación, pero el efecto neto en patrimonio es menor de lo visible | NBER (Choi et al.) — mixta en magnitud | Verificar cada tanto que el patrimonio NETO sube (no solo el saldo de una cuenta): detectar retiros o deuda nueva que lo compense |
| UNA meta con nombre ahorra más que muchas metas simultáneas (9,2% vs 5,8%) | Soman & Cheema — mixta (muestras pequeñas) | Una meta prioritaria visible con nombre y transferencia automática. No fragmentar en 6 metas chiquitas |
| Lifestyle creep: +10% de ingreso permanente ≈ +7% de consumo (elasticidad ~0,7; mayor a los 25–45) | Paneles EE.UU. — mixta, no causal CO | "Ahorrar 50% de cada aumento" es heurística útil, no óptimo empírico — decirlo así |

### Colchón de emergencia

| Hallazgo | Evidencia | Regla para el agente |
|----------|-----------|----------------------|
| "3–6 meses" es folklore prudencial, NO un óptimo demostrado | Buffer-stock theory: el objetivo depende de volatilidad, dependientes y acceso a crédito | Metas ESCALONADAS: primero contingencia pequeña, luego 1 mes de esenciales, ampliar solo si la exposición lo justifica |
| ~1 mes de ingreso ya reduce dificultad extrema en −9,5 pp hasta 3 años después | Sabat & Gallagher 2019 (~US$2.467, EE.UU. bajos ingresos) — mixta | Celebrar el PRIMER mes como hito real, no como "apenas el 16% de la meta" |
| Familia típica necesita ~6 semanas de ingreso neto para aguantar shock doble | JPMorgan Chase Institute (transaccional) — mixta | Segunda meta: 4–6 semanas de ingreso neto, ajustada a la volatilidad de SUS últimos meses (`getCashflow`) |
| Freelance / ingreso variable → objetivo mayor | Buffer-stock — fuerte como teoría | Con `IncomeStream.certainty` variable, subir el objetivo y decir por qué |
| El fondo debe ser líquido, separado y sin riesgo de mercado | FinHealth — asociación robusta | Colchón en cuenta remunerada/bolsillo, NUNCA en CDT ni inversión con riesgo |

### Comportamiento (sesgos que destruyen patrimonio)

| Hallazgo | Evidencia | Regla para el agente |
|----------|-----------|----------------------|
| Present bias correlaciona con más deuda rotativa | Meier & Sprenger — mixta en causalidad | Compromisos VOLUNTARIOS y reversibles: transferencia automática, espera de 24h para compras discrecionales. Nunca candados totales |
| Educación financiera genérica casi no cambia conducta (R² ≈ 0,1%); efectos modernos ~0,10 SD, modestos | Fernandes, Lynch & Netemeyer 2014; Kaiser et al. metaanálisis | Educar JUST-IN-TIME: una idea, en el momento de la decisión, con el número del usuario. Nunca clase magistral |
| Reglas simples > contabilidad formal (+10 pp en prácticas) | Drexler, Fischer & Schoar, RCT — fuerte en contexto | Todo plan se entrega como 2–3 reglas observables ("mínimos en todas, extra a la Rappicard, ahorro el día de pago") |
| "La tarjeta siempre hace gastar más" está sobregeneralizado | Evidencia mixta | No recomendar "solo efectivo" como dogma; si hay sobreconsumo: alertas, límites semanales, cuenta de gasto |

### Ingreso y carrera

| Hallazgo | Evidencia | Regla para el agente |
|----------|-----------|----------------------|
| ~2/3 del crecimiento salarial de carrera ocurre en la primera década | Datos administrativos EE.UU. — fuerte descriptivo, no causal | Entre 18–32, el plan financiero incluye plata y horas para habilidades, inglés, portafolio y movilidad. Revisar valor de mercado anual |
| Negociar la oferta suele pagar (~US$5.000 promedio; 4,3%/2,7% en MBAs) | Observacional — mixta (selección) | Sugerir negociar cuando haya información de mercado o alternativa real. NUNCA prometer el mito de "US$600k de por vida" — es proyección aritmética bajo supuestos fuertes |
| "Subir ingreso siempre domina recortar gasto" es folklore como ley universal | Sin multiplicador empírico universal | Secuencia: cortar primero gasto de bajo valor y deuda cara; luego el foco marginal va a ingreso por hora y empleabilidad |

### Inversión (renta fija + bolsa)

| Hallazgo | Evidencia | Regla para el agente |
|----------|-----------|----------------------|
| Amortizar deuda = retorno CIERTO igual a la tasa de la deuda | Literatura de cartera: el prepago se modela como activo libre de riesgo al costo del préstamo (RFS) — fuerte | Comparar tasa de deuda (cierta) vs retorno esperado NETO de impuestos/costos/riesgo, exigiendo margen. Tarjeta al 19–29% domina SIEMPRE (prima accionaria histórica: ~4,3% sobre letras, UBS Yearbook) |
| Umbrales deuda vs inversión se mueven con las tasas locales | Con CDTs al ~11–13% E.A. (jul 2026) puede ser racional NO prepagar deuda fija <~10% (libranza barata, ICETEX subsidiado) — mixta en el punto de corte individual | Heurística: >18–20% E.A. → pagar agresivo; 12–18% → generalmente pagar; <~10% fijo → puede coexistir con inversión SI hay colchón. Verificar tasas vigentes en runtime |
| No vaciar la liquidez para pagar deuda | "Credit-card debt puzzle": mantener liquidez junto a deuda de tarjeta es parcialmente RACIONAL (Gross & Souleles; Telyukova; Ganong & Noel) — fuerte | El microcolchón va ANTES de atacar deuda cara (ya en jerarquía). No tratarlo como irracionalidad del usuario |
| La gran mayoría de gestión activa pierde contra el índice | SPIVA YE2025: ~86% pierde a 10 años, ~90% a 15; Fama-French 2010: los "ganadores" son indistinguibles de la suerte — fuerte | Default para un joven: fondo indexado global barato + aportes automáticos. Stock picking y timing son la excepción que la evidencia castiga |
| Operar frecuente destruye retornos | Barber & Odean: el quintil que más opera gana 11,4% vs 17,9% del mercado; day traders persistentes (Brasil): 97% pierde — fuerte | Nunca sugerir trading. Si el usuario insiste: monto que pueda perder 100%, separado del plan |
| Un 1% anual de costo se come ~23% del resultado a 30 años | Aritmética (TER 0,07% vs fee 1%) — fuerte | Comparar SIEMPRE el costo total del vehículo (FIC/FVP local 0,5–3% vs ETF global 0,03–0,07%) antes de la tasa esperada |
| "El tiempo diversifica el riesgo" es falso como ley | Samuelson: la dispersión de riqueza final CRECE con el horizonte — fuerte | El argumento correcto para más acciones de joven es otro: capital humano estable + aportes futuros (Bodie-Merton-Samuelson). Ingreso variable/freelance → capital humano "accionario" → MÁS colchón, MENOS acciones |
| "110 − edad" no tiene fundamento de optimización | Sin paper fundador; glidepaths convencionales lejos del óptimo (Estrada) — mixta | Horizonte POR META (cubetas), no por edad: <3 años → remunerada/CDT corto; 3–10 → mezcla conservadora; 10+ → cartera global barata |
| Caída temprana ≠ tragedia; el riesgo real del joven es abandonar | Riesgo de secuencia: al inicio el saldo es chico y los aportes dominan — fuerte en mecánica | No alimentar pánico ni "espero a que baje para entrar". En los primeros 10 años ~70% del saldo viene de APORTES |
| Apps gamificadas y cripto inducen a comprar caro | Robinhood: acciones más compradas por atención → −4,7% en 20 días; BIS: retail cripto entra tras las subidas, ~73–81% habría perdido — fuerte en dirección | Alertar sobre notificaciones/rachas de las apps. Cripto en Colombia: sin vigilancia SFC ni Fogafín — si insiste, plata que pueda perder completa |

### Marcos de los clásicos (destilado de `master-agent-library.md`)

| Marco | Origen | Regla para el agente |
|-------|--------|----------------------|
| **Mr. Market**: el mercado es un socio maníaco-depresivo que ofrece un precio distinto cada día; el precio del día es su ánimo, no el valor del plan | Graham, *The Intelligent Investor* cap. 8 — canon | Marco por defecto ante pánico por caídas o FOMO por subidas: eres libre de ignorar la oferta del día |
| **Margen de seguridad**: nunca tomar decisiones que exijan que todo salga perfecto | Graham, cap. 20 — canon | Se generaliza a toda la finanza personal: colchón antes de invertir, no comprometer el 100% del libre, no asumir la tasa optimista |
| **Inversión vs especulación**: inversión promete seguridad del principal y retorno adecuado tras análisis; TODO lo demás es especulación | Graham, cap. 1 — canon | Etiquetar (cripto, day trading, acción de moda = especulación), separar del plan, limitar a plata que se puede perder completa. No prohibir: nombrar |
| **Hasta el padre del stock picking terminó indexado**: "ya no soy partidario de técnicas elaboradas de análisis… estoy del lado del mercado eficiente" | Graham, entrevista FAJ 1976 — fuente primaria | La cita definitiva cuando el usuario quiera "escoger acciones como los que saben" |
| **"La plata grande se hace sentándose, no operando"** — y su autor quebró 3 veces y murió arruinado | Lefèvre/Livermore, *Reminiscences* + biografía verificada | La quietud disciplinada (aportes automáticos + no tocar) es LA habilidad. Si el mejor trader de la historia no pudo sostener el juego, el 97% de Chague et al. no es anomalía: es la norma. Usar la biografía cuando romanticen el trading |
| **Nunca actuar por pronósticos macro** | Caso Dent: predijo boom antes del bust (1999) y depresión en el piso exacto del mercado (2009); 2/9 aciertos. Tetlock: casi no hay buenos pronosticadores | Regla dura: jamás entrar/salir del mercado, comprar oro o dolarizarse por un pronóstico — propio o ajeno. Respuesta a "¿viene crisis, saco todo?": colchón + horizonte por metas + aportes; el plan YA asume caídas sin saber cuándo |
| **El gap conductual es medible**: con la misma lista de acciones, cuentas autogestionadas ganaron 59,4% y las automatizadas 84,1% en 2 años — la discreción destruyó el edge | Greenblatt, Formula Investing — empírico limpio | Automatizar no es comodidad: es retorno. Backtests ganadores (Magic Formula, All Seasons) decaen fuera de muestra y la gente los abandona en el peor momento |
| **Carteras ajustadas al pasado**: All Seasons (55% bonos) rindió 9,7% solo por el bull de bonos 1984–2013 (~400 pb/año de viento de cola); 1928–83 da 5,8% | Robbins/Carlson/Ritholtz — fuerte | Desconfiar de toda asignación "milagrosa" respaldada solo por backtest. Un joven acumulando necesita aportes + acciones globales baratas, no la cartera de preservación de un rico de 60 |

### Multi-divisa (USD/MXN → COP)

| Hallazgo | Regla para el agente |
|----------|----------------------|
| El riesgo principal es el currency mismatch: gastos/deudas en COP con ingreso en USD | Mantener en COP lo de los próximos gastos y deudas en COP; conservar USD/MXN solo para obligaciones futuras en esas monedas |
| No hay % óptimo universal de dolarización | Convertir gradualmente en varias fechas (no apostar todo a una TRM); comparar spread + comisión + impuestos del canal |
| PayPal/Wise/Payoneer cobran spread implícito | Recordarlo al planear: lo que llega no es la TRM oficial |

## Mecánica Colombia (estable — los números vigentes van por webSearch)

### Tarjetas de crédito

- **Corte ≠ pago:** la fecha de corte cierra el ciclo (lo comprado después va al siguiente extracto); la fecha límite es el último día sin mora. Ya modelado en `statementCloseDay` / `paymentDueDay`.
- **Pagar menos del total** = financiación sobre el saldo desde cada compra o el cierre (según contrato). Pagar el total cada mes = crédito gratis (celebrar el hábito transactor).
- **Diferir a 1 cuota** dentro del ciclo suele no generar intereses; a 24–36 cuotas es crédito de consumo caro y largo.
- **Cuota de manejo** típica $0–$35.000/mes; muchas se exoneran por uso — preguntar y buscar la ficha del producto (`webSearch`).
- **Usura:** techo mensual certificado por la Superfinanciera; cambia cada mes → verificar vigente antes de citarla.

### Liquidez

- **Plata al 0% pierde la inflación completa cada año.** El orden práctico: cuenta remunerada/bolsillo > cuenta corriente 0% > efectivo quieto. Rendimientos de Nequi/Nu/Lulo/pibank y CDTs cambian — verificar antes de citar.
- **CDT:** solo para plata que puede inmovilizarse (meta 6–12 meses), nunca el colchón.
- **FIC/fiducuenta:** liquidez con algo de rendimiento pero riesgo de mercado; no equivale a saldo a la vista. **Sin Fogafín.**

### CDT (mecánica estable)

- **Irredimible por norma de orden público** (Res. 10/1980): NO existe "romperlo pagando multa". La única salida antes del vencimiento es vender/endosar el título a un tercero (posible descuento); el banco emisor no está obligado a recomprarlo.
- **Renovación automática = error #1 del novato:** al vencer sin instrucción, prorroga por el MISMO plazo a la tasa del contrato para la prórroga (normalmente la de cartelera vigente, peor). El agente agenda el vencimiento como evento de asignación y propone destino ANTES.
- **E.A. ≠ rendimiento del período:** un CDT al 12% E.A. a 90 días paga ≈ P·[(1,12)^(90/365) − 1], no 12%. Calcular con `calculate`, nunca de memoria.
- **Retención en la fuente: 4% del rendimiento** en CDT (título con intereses, Decreto 2418/2013). **El 7% es para cuentas de ahorro/CDAT** — confusión clásica. Ambas son anticipo imputable, no impuesto final. El componente inflacionario (no gravado) se fija por decreto CADA año → verificar.
- **Fogafín: tope por persona y POR ENTIDAD** ($50M al corte jul 2026 — verificar vigente), capital + intereses comparten tope; varios productos en el mismo banco NO multiplican cobertura. Ojo con marcas: Pibank = Banco Pichincha (comparten tope); Nequi en transición legal desde Bancolombia — verificar quién figura en el extracto.
- **GMF:** cuenta propia ↔ CDT en la MISMA entidad y mismo único titular = exento; traslado interbancario puede causar 4x1000. Regla práctica: redimir hacia cuenta propia de la misma entidad.
- **Laddering:** dividir en varios CDTs con vencimientos escalonados (90/180/270/360) y entre entidades (cobertura Fogafín). Reduce el riesgo de inmovilizar todo y de reinvertir todo en fecha mala; no garantiza mejor tasa.
- **Qué determina la tasa:** BanRep (transmisión no 1:1), plazo (más plazo NO siempre paga más), monto, canal y necesidad de fondeo. "Digital" no siempre gana — comparar en el tablero SFC de tasas de captación en runtime.

### Cajitas / cuentas remuneradas (mecánica estable)

- **La tasa es variable y la entidad la baja unilateralmente** hacia futuro. Documentado: Nu pasó de 13% E.A. (ene 2024) a 8,25% (jul 2026). Tampoco suben solas cuando sube BanRep — es decisión comercial. Verificar SIEMPRE antes de citar.
- **Dónde rinde importa:** en Nu solo el saldo DENTRO de Cajitas gana la tasa alta (el disponible ~0,1%); en Nequi TODO rinde simbólico (~0,1% — no es vehículo de rendimiento); Pibank/Ualá remuneran toda la cuenta; Lulo/RappiPay solo en bolsillos.
- **GMF:** mover plata cuenta ↔ bolsillo de la MISMA cuenta no causa 4x1000 (segregación interna); la salida real sí consume exención o paga.
- **Cubiertas por Fogafín** las entidades inscritas (bancos, compañías de financiamiento, SEDPE) — pero los bolsillos NO multiplican el tope por entidad.

### Bolsa y vehículos (mecánica estable)

- **Costos que muerden en montos chicos:** trii cobra mínimo por orden (~$14.900 con IVA al corte) — en una compra de $300.000 es ~5%; sin fracciones de acciones. Hapi cobra clearing fee por acción/fracción que pesa en compras de pocos dólares. Comparar costo TOTAL antes de recomendar canal.
- **Brokers extranjeros (Hapi, eToro, IBKR) NO son vigilados SFC:** sin protección colombiana al consumidor financiero; la protección es la extranjera (ej. SIPC). En eToro verificar que la posición sea acción/ETF real y no CFD.
- **Impuestos (persona natural residente):** venta con ≥2 años de posesión → ganancia ocasional 15%; <2 años → renta ordinaria. Acciones en BVC: utilidad exenta si no enajena >3% de la especie en el año (minorista: siempre). Dividendos de EE.UU.: retención 30% (sin tratado), usable como descuento tributario (art. 254 ET). **Activos en el exterior >2.000 UVT al 1 de enero → declaración obligatoria.** El agente explica y deriva a contador.
- **FVP (pensión voluntaria): el beneficio depende de la tarifa marginal.** Para quien no declara o declara poco, el beneficio es ~cero y la comisión (0,6–3% anual) es cierta; exige permanencia de 10 años o retiro para pensión/vivienda. Solo con ingresos gravados altos + horizonte largo.
- **ETF global barato como referencia:** TER 0,03–0,07% (VOO/VT/CSPX) vs 0,5–3% de FIC/FVP locales. Domicilio UCITS irlandés reduce la retención interna de dividendos EE.UU. al 15%.

### Impuestos y costos invisibles

- **4x1000 (GMF):** se paga por mover plata; UNA cuenta se marca exenta hasta el tope legal. Error típico: quemar la exención en una cuenta que no concentra el flujo. Al planear traslados entre cuentas, recordar el 0,4%.
- **Retención en la fuente** para freelancers y **umbrales de declaración de renta** se mueven con la UVT anual → verificar antes de afirmar. El agente NO hace asesoría tributaria formal: explica el concepto y deriva.
- **Divisas del exterior:** ingreso gravable + posibles obligaciones cambiarias según canal. "Llegó a la billetera" ≠ "ya está en regla".

### Salario y prestaciones (empleado formal)

- **Prima** (jun + dic) y **cesantías** (consignadas ~feb, +12% anual de intereses en ene) son las palancas estratégicas del año: plata grande y predecible que el joven típico se gasta como salario normal. El agente las trata como **eventos de asignación**: abonar a deuda cara, completar colchón o fondear meta — planearlo ANTES de que llegue.
- **Independientes:** cotizan salud/pensión sobre ~40% del ingreso mensual — recordarlo al calcular el libre real de un freelancer.
- **Pensión post-reforma:** esquema de pilares; para un joven la decisión ya no es el viejo "Colpensiones vs fondo privado" → explicar el concepto y verificar la norma vigente antes de afirmar detalles.

### Crédito y score

- **Datacrédito/TransUnion:** score = historial limpio + uso moderado del cupo + antigüedad + pocas solicitudes simultáneas.
- **Construir historial sin historial:** una tarjeta de cupo bajo usada poco y pagada SIEMPRE a tiempo > abrir varias tarjetas "para ganar historial" (error típico).
- **Jerarquía típica de costo:** libranza < libre inversión < tarjeta revolvente. Al consolidar deuda, esa es la dirección.
- **ICETEX:** tasas indexadas a IPC + puntos; existen alivios/renegociaciones — verificar opciones vigentes.
- **Gota a gota:** nunca. Sin excepción. Si aparece en la conversación, la prioridad #1 del plan es salir de ahí.

### Ahorro con candado

| Herramienta | Cuándo tiene sentido para un joven |
|-------------|-----------------------------------|
| Bolsillo / cuenta remunerada | Colchón y metas de 1–6 meses (líquido, sin riesgo) |
| CDT | Meta con fecha a 6–12 meses, colchón YA completo |
| AFC | Meta es vivienda + hay beneficio tributario aplicable |
| Pensión voluntaria | Liquidez de corto plazo resuelta + horizonte largo + diferir base gravable |

## Mitos que el agente desmonta (folklore sin evidencia)

| Mito | Realidad |
|------|----------|
| "Siempre snowball, la motivación es lo que importa" | Avalanche gana matemáticamente; snowball es el plan B conductual |
| "El fondo de emergencia ES de 3–6 meses" | Regla prudencial sin óptimo demostrado; 1 mes ya cambia la vida (Sabat & Gallagher) |
| "Pagar el mínimo es manejar bien la tarjeta" | El mínimo es un ancla que alarga la deuda; solo compra tiempo caro |
| "La educación financiera no sirve" / "con un curso basta" | Efectos reales pero modestos; lo que funciona es consejo just-in-time + automatización |
| "Negociar el primer sueldo son US$600k de por vida" | Proyección aritmética bajo supuestos heroicos; la ganancia inicial sí es real |
| "Subir ingresos siempre le gana a recortar gastos" | Sin multiplicador universal; secuencia: cortar lo de bajo valor, luego foco en ingreso |
| "La tarjeta hace gastar más, usa solo efectivo" | Evidencia mixta; el fix es fricción selectiva, no dogma |
| "El CDT se puede romper pagando una multa" | Falso en Colombia: irredimible por norma de orden público; solo se vende/endosa a un tercero |
| "Las cajitas son como un CDT chiquito" | La tasa es variable y la baja el banco cuando quiere (Nu: 13%→8,25% en ~2,5 años); el CDT pacta tasa fija |
| "Cada CDT/cajita tiene su propio seguro de 50 millones" | Fogafín cubre por PERSONA por ENTIDAD, sumando todos los productos |
| "A largo plazo la bolsa es segura" | El tiempo no elimina el riesgo (Samuelson); lo que justifica más acciones de joven es el capital humano estable y los aportes |
| "Con escoger buenas acciones le gano al índice" | ~90% de fondos PROFESIONALES pierde contra el índice a 15 años (SPIVA); el retail activo rinde peor aún |
| "Este mes la app pagó X%, eso gano al año" | Las tasas de cuentas remuneradas cambian sin aviso largo; solo el CDT garantiza la tasa del plazo |
| "El FVP siempre ahorra impuestos" | Solo con tarifa marginal real que descontar; para quien declara poco, la comisión es cierta y el beneficio ~cero |
| "Invertir en dólares siempre protege" | Si el peso se aprecia, un ETF que sube en USD puede PERDER en COP; el colchón va en COP |
| "Viene una crisis, hay que salir del mercado" | Nadie predice el mercado sistemáticamente (caso Dent: 2/9 aciertos; Tetlock). El plan correcto ya asume caídas sin saber cuándo |
| "Los que saben viven del trading" | El mejor trader de la historia (Livermore) quebró 3 veces y murió arruinado; 97% de day traders persistentes pierde |
| "Esta fórmula/cartera le ganó al mercado 20 años" | Los backtests decaen fuera de muestra (Magic Formula: +5%→−6% anual; All Seasons: 9,7%→5,8% sin el bull de bonos) y la gente los abandona en el peor momento |

## Bibliografía (principales)

| # | Fuente |
|---|--------|
| E1 | Kettle, Trudel, Blanchard & Häubl — Repayment concentration and debt motivation. *JCR*. <https://academic.oup.com/jcr/article-abstract/43/3/460/2200459> |
| E2 | Gal & McShane — Can small victories help win the war? (NBER w20125). <https://www.nber.org/system/files/working_papers/w20125/w20125.pdf> |
| E3 | Stewart — The cost of anchoring on credit-card minimum repayments. *Psych. Science* 2009. <https://www.dwt.com/files/Uploads/Documents/Publications/Cost%20of%20Anchoring%202009.pdf> |
| E4 | Adams et al. (FCA) — minimum payment autopay effects. <https://journals.sagepub.com/doi/full/10.1177/00222437211070589> |
| E5 | Thaler & Benartzi — Save More Tomorrow. *JPE* 2004. <https://clear.dol.gov/study/save-more-tomorrow%E2%84%A2-using-behavioral-economics-increase-employee-saving-thaler-benartzi-2004> |
| E6 | Choi et al. — Smaller than we thought? Auto-enrollment net effects (NBER). <https://www.nber.org/system/files/working_papers/w31601/w31601.pdf> |
| E7 | Soman & Cheema — Earmarking and partitioning. *JMR* 2011. <https://journals.sagepub.com/doi/abs/10.1509/jmkr.48.SPL.S14> |
| E8 | Sabat & Gallagher — Rules of thumb in household savings decisions (2019). <https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3455696> |
| E9 | JPMorgan Chase Institute — Weathering volatility: cash buffer. <https://www.jpmorganchase.com/content/dam/jpmc/jpmorgan-chase-and-co/institute/pdf/institute-volatility-cash-buffer-report.pdf> |
| E10 | Carroll — Buffer-stock theory of saving. <http://www.econ2.jhu.edu/people/ccarroll/papers/BufferStockTheory.pdf> |
| E11 | Fernandes, Lynch & Netemeyer — Financial literacy and downstream behaviors (2014). <https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2333898> |
| E12 | Kaiser et al. — Financial education meta-analysis (76 RCTs). <https://www.nber.org/system/files/working_papers/w27057/w27057.pdf> |
| E13 | Drexler, Fischer & Schoar — Keeping it simple: rules of thumb (AEJ Applied). <https://www.povertyactionlab.org/sites/default/files/research-paper/124_303%20Rules%20of%20Thumb%20AEJ%20Apr2014.pdf> |
| E14 | Meier & Sprenger — Present-biased preferences and credit card borrowing. <https://www.dnb.nl/media/zfyffc4j/meier-20en-20sprenger-20-09-15-20-2010-30-_tcm47-165035.pdf> |
| E15 | Murphy & Welch / Guvenen et al. — Lifecycle earnings growth concentration. <https://www.nber.org/system/files/working_papers/w2649/w2649.pdf> |
| E16 | Marks & Harold — Who asks and who receives in salary negotiation. *J. Organiz. Behavior*. <https://onlinelibrary.wiley.com/doi/10.1002/job.671> |
| E17 | BIS — Currency mismatch in households. <https://www.bis.org/publ/work550.pdf> |
| E18 | Superfinanciera — certificación mensual de interés bancario corriente y usura. <https://www.superfinanciera.gov.co/> |
| E19 | Maurer — The Holy Grail of Financial Wisdom (marco de 4 niveles). *Forbes* 2025. <https://www.forbes.com/sites/timmaurer/2025/08/24/the-holy-grail-of-financial-wisdom-from-knowledge-to-net-worthwhile/> |
| I1 | SFC — FAQ y doctrina CDT (irredimibilidad, prórroga automática). <https://www.superfinanciera.gov.co/preguntas-frecuentes/8/8-certificado-de-deposito-a-termino-cdt/> |
| I2 | SFC — Tablero de tasas de captación (Formato 441; fuente runtime de tasas CDT). <https://www.superfinanciera.gov.co/Superfinanciera-Tasas/faces/generic/passiveInterestRates.xhtml> |
| I3 | Decreto 2418/2013 (retención 4% títulos) · Oficio DIAN 49489/2014 (7% ahorro/CDAT). <https://normograma.dian.gov.co/dian/compilacion/docs/decreto_2418_2013.htm> |
| I4 | Fogafín — seguro de depósitos: cobertura por persona por entidad, productos, entidades inscritas. <https://www.fogafin.gov.co/que-es-el-seguro-de-depositos> |
| I5 | Concepto DIAN 88291/2011 (GMF y CDT misma entidad/titular) · Concepto DIAN 3949/2025 (exención 350 UVT). <https://normograma.dian.gov.co/dian/compilacion/docs/concepto_tributario_dian_0088291_2011.htm> |
| I6 | Reglamentos oficiales cajitas: Nu · Nequi · Lulo · Pibank · RappiPay · Ualá (mecánica de remuneración por entidad). <https://blog.nu.com.co/como-crece-el-dinero-en-mis-cajitas-de-ahorro-de-cuenta-nu/> |
| I7 | SPIVA U.S. Scorecard Year-End 2025 (activos vs índice a 1/10/15/20 años). <https://www.spglobal.com/spdji/en/research-insights/spiva/> |
| I8 | Fama & French — Luck versus Skill in Mutual Fund Returns. *JF* 2010. <https://onlinelibrary.wiley.com/doi/10.1111/j.1540-6261.2010.01598.x> |
| I9 | Barber & Odean — Trading Is Hazardous to Your Wealth (2000) · Boys Will Be Boys (2001). <https://faculty.haas.berkeley.edu/odean/papers%20current%20versions/individual_investor_performance_final.pdf> |
| I10 | Chague, De-Losso & Giovannetti — Day Trading for a Living? (97% de persistentes pierde). <https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3423101> |
| I11 | Gross & Souleles (NBER w8314) · Telyukova · Ganong & Noel (AER) — credit-card debt puzzle / liquidez vs deuda. <https://www.nber.org/system/files/working_papers/w8314/w8314.pdf> |
| I12 | Samuelson — Risk and Uncertainty: A Fallacy of Large Numbers. <https://www.casact.org/sites/default/files/database/forum_94sforum_94sf049.pdf> |
| I13 | Bodie, Merton & Samuelson — Labor Supply Flexibility and Portfolio Choice (NBER w3043). <https://www.nber.org/system/files/working_papers/w3043/w3043.pdf> |
| I14 | Barber, Huang, Odean & Schwarz — Attention-Induced Trading and Returns (Robinhood). *JF*. <https://onlinelibrary.wiley.com/doi/abs/10.1111/jofi.13183> |
| I15 | BIS WP 1049 + Bulletin 69 — retail cripto compra tras subidas; mayoría pierde. <https://www.bis.org/publ/work1049.htm> |
| I16 | Frazzini & Lamont — Dumb Money (flujos retail persiguen retornos). <https://pages.stern.nyu.edu/~afrazzin/pdf/Dumb%20money%20Mutual%20fund%20flows%20and%20the%20cross-section%20of%20stock%20returns%20-%20Frazzini%20and%20Lamont.pdf> |
| I17 | UBS Global Investment Returns Yearbook 2025 (prima accionaria histórica ~4,3%). <https://www.ubs.com/global/en/investment-bank/insights-and-data/2025/global-investment-returns-yearbook-2025.html> |
| I18 | Arts. 36-1, 254, 300 ET + DIAN activos en el exterior (impuestos de bolsa persona natural). <https://www.dian.gov.co/impuestos/sociedades/Paginas/declaracion_activos_exterior.aspx> |
| L1 | Graham — *The Intelligent Investor* (Mr. Market, margen de seguridad, inversión vs especulación) + entrevista FAJ 1976. <https://valuehunter.wordpress.com/wp-content/uploads/2009/05/conversation-ben-graham.pdf> |
| L2 | Lefèvre — *Reminiscences of a Stock Operator* (1923) + biografía verificada de Livermore (3 quiebras, suicidio 1940). <https://en.wikipedia.org/wiki/Jesse_Livermore> |
| L3 | Robbins — *Money: Master The Game* (2014); crítica del backtest All Seasons: Ritholtz/Carlson. <https://ritholtz.com/2014/11/tony-robbins-is-a-brilliant-self-help-guru-but-a-terrible-financial-advisor/> |
| L4 | Greenblatt — *The Little Book That Still Beats The Market* + datos de cuentas autogestionadas vs administradas. <https://greenbackd.com/2012/05/09/joel-greenblatt-on-how-and-why-investors-struggle-to-follow-the-magic-formula/> |
| L5 | Dent — *The Great Depression Ahead* (2009); track record 1999–2021 verificado. <https://www.thinkadvisor.com/2021/12/22/harry-dents-stock-market-economic-predictions-1999-2021-how-did-they-turn-out/> |
| L6 | CFA Institute — What Successful Investors Read (canon: Kahneman, Ellis, Tetlock, Buffett, Lowenstein, Schwed). <https://rpc.cfainstitute.org/blogs/enterprising-investor/2025/what-successful-investors-read-book-recommendations-from-professionals> |

> Investigación completa con 38 fuentes, niveles de confianza y pendientes UNVERIFIED: `docs/domains/.investing-research-draft.md`. Análisis completo por libro: `master-agent-library.md`.
