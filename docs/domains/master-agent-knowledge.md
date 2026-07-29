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
- **FIC/fiducuenta:** liquidez con algo de rendimiento pero riesgo de mercado; no equivale a saldo a la vista.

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
