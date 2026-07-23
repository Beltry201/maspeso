# UML — capa financiera (Plano A + B)

**Estado: CERRADA** · Vista conceptual para schema local. No es código.

```mermaid
classDiagram
  class Profile {
    id
    displayName
    age
    activity
    profession
    intention
    agentTone
    baseCurrency COP
    timezone
  }

  class IncomeStream {
    id
    label
    kind
    amount
    currency
    frequency
    certainty
    nextDate
  }

  class Receivable {
    id
    label
    amount
    currency
    dueDate
    status
  }

  class Debt {
    id
    label
    kind
    balance
    currency
    minPayment
    interestNote
    dueDay
  }

  class Subscription {
    id
    label
    amount
    currency
    cycle
    nextCharge
    active
  }

  class Goal {
    id
    title
    targetAmount
    currency
    deadline
    status
  }

  class GoalContribution {
    id
    amount
    currency
    at
  }

  class ExchangeRate {
    id
    pair
    rate
    asOf
    source
  }

  class Conversation {
    id
    startedAt
  }

  class Message {
    id
    role
    body
    at
  }

  class Recommendation {
    id
    type
    summary
    rationale
    createdAt
  }

  class Assumption {
    id
    field
    value
    declaredToUser
  }

  Profile "1" --> "*" IncomeStream
  Profile "1" --> "*" Receivable
  Profile "1" --> "*" Debt
  Profile "1" --> "*" Subscription
  Profile "1" --> "*" Goal
  Profile "1" --> "*" ExchangeRate
  Goal "1" --> "*" GoalContribution
  Profile "1" --> "*" Conversation
  Conversation "1" --> "*" Message
  Conversation "1" --> "*" Recommendation
  Recommendation "1" --> "*" Assumption
```

## MoneyPicture (no clase persistente obligatoria)

Value object / DTO calculado:

| Campo | Origen |
|-------|--------|
| `freeThisPeriod` | ingresos esperados − obligaciones del periodo − aportes a metas planificados |
| `runwayMonths` | liquidez declarada / gasto mensual esencial |
| `nextObligations[]` | deudas + suscripciones ordenadas por fecha |
| `debtAttackOrder[]` | ranking del agente (puede vivir en Recommendation) |
| `byCurrency` | totales COP / USD / MXN + equivalente COP |

## Enums

`Currency`: COP | USD | MXN  
`IncomeFrequency`: monthly | biweekly | weekly | irregular  
`IncomeCertainty`: certain | likely | variable  
`ReceivableStatus`: open | paid | written_off  
`DebtKind`: credit_card | consumer_loan | education | other  
`SubscriptionCycle`: monthly | yearly | weekly  
`GoalStatus`: active | completed | paused  
`MessageRole`: user | agent | system  
`RecommendationType`: debt_priority | cut_subscription | goal_plan | cash_warning | fx_note  
`RateSource`: manual | reference
