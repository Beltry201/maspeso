# ADR 003: Behavior analytics local (beta)

## Estado

Aceptado (beta / círculo cerrado)

## Contexto

Para probar Maspeso con un círculo pequeño de amigos necesitamos saber **cómo** usan la app (sesiones, clics, orden de features), sin romper local-first ni telemetría de montos.

## Decisión

| Tema | Elección |
|------|----------|
| Dónde vive | SQLite local (`analytics_*`), en tiempo real |
| Red | Ninguna. Export on-demand a JSON en `{appDataDir}/analytics/exports/` |
| Sesión | Arranca al abrir; termina a los **5 min de idle** o al **cerrar la app** |
| Qué se guarda | Eventos de UI/agente categóricos (view, tool name, op, outcome) |
| Qué **no** | Montos, texto de chat, API keys, filas del ledger |
| Identidad | `install_id` UUID estable por máquina |

## Consecuencias

- Panel Conexiones → pestaña Feedback: **Exportar diagnóstico** (logs de error + analytics de uso en un JSON) + abrir carpeta + copiar install ID. También export solo de analytics.
- Recolección de feedback: USB / WhatsApp / copia de archivos, no sync.
- Si el producto pasa a producción abierta, reabrir este ADR (opt-in, retención, o apagar).

## No decide

- Dashboard de análisis in-app.
- Crash reporting remoto.
- Sync remoto.
- Captura de panics Rust nativos a archivo.
