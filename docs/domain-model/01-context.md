# Dos planos — contexto

**Estado: CERRADA**

```mermaid
flowchart TB
  subgraph planeA [Plano_A_Verdad_local]
    Profile
    IncomeStream
    Receivable
    Debt
    Subscription
    Goal
    ExchangeRate
  end

  subgraph derived [Derivado]
    MoneyPicture
  end

  subgraph planeB [Plano_B_Agente]
    Conversation
    Recommendation
    Assumption
  end

  planeA --> MoneyPicture
  planeA --> planeB
  planeB -->|preguntas_inteligentes| planeA
  MoneyPicture --> planeB
```

## Flujo de verdad

1. El usuario (asistido por el agente) escribe hechos en **A**.
2. La app calcula **MoneyPicture** desde A + tasas.
3. El agente lee A + MoneyPicture, produce **Recommendation** / **Assumption** en B.
4. Si el usuario acepta una corrección ("el arriendo es el 5"), se actualiza A — nunca se "parchea" solo B.

## Por qué importa

Mezclar recomendación con saldo es la vía rápida a un Excel mentiroso. El usuario debe poder auditar: "esto lo dijiste tú" vs "esto lo asumió el agente".
