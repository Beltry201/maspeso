# ADR 002: Multi-proveedor LLM + Conexiones

## Estado

Aceptado (revisado)

## Contexto

Fase 2 necesita inferencia remota con tool-calling. El usuario quiere elegir modelo como en Cursor (Grok, Claude, GPT) y un lugar único para API keys — no solo LLM, también integraciones futuras (Gmail, etc.).

## Decisión

| Tema | Elección |
|------|----------|
| UX | **Modelo global** del agente + **Ajustes → Conexiones** |
| Cambio de modelo | Bloqueado mientras hay un turno en curso (`busy`) |
| Proveedores LLM v1 | **xAI (Grok)**, **Anthropic (Claude)**, **OpenAI**, **custom OpenAI-compatible** |
| Preferencia por defecto | xAI → Anthropic → OpenAI → custom (según keys presentes) |
| Protocolos | Chat Completions (xAI / OpenAI / custom) · Messages API (Anthropic) |
| Keys | Storage local por conexión (`maspeso.connections.secrets`) |
| Integraciones | Mismo panel; stubs `comingSoon` (ej. Gmail) hasta cablear |

## Consecuencias

- El loop de tools es agnóstico al proveedor (`chatWithTools` despacha).
- Sin key del proveedor del modelo elegido, el agente pide abrir Ajustes → Conexiones.
- Añadir un LLM nuevo = entrada en catálogo + cliente (si el protocolo ya existe, solo catálogo + conexión).

## No decide (aún)

- Modo offline degradado.
- Keychain del SO.
- OAuth para Gmail / otras integraciones.
