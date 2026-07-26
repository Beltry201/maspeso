# ADR 001: Local-first desktop (Tauri + SQLite)

## Estado

Aceptado

## Contexto

Maspeso es una app **personal** de finanzas. Los datos son sensibles; el producto promete privacidad y no open banking en v1 ([product-boundaries](../product-boundaries.md)). Necesitamos:

- App de escritorio (**macOS + Windows x64**).
- Persistencia local confiable.
- UI web moderna (React + shadcn) sin operar un backend de datos financieros.
- Empaquetado razonable y superficie de ataque contenida.

Alternativas consideradas: **Electron** (ecosistema maduro, binario pesado) vs **Tauri 2** (webview del sistema, binario liviano, Rust para I/O local).

## Decisión

| Capa | Elección |
|------|----------|
| Shell desktop | **Tauri 2** |
| UI | **React + TypeScript + Tailwind + shadcn/ui** |
| Storage | **SQLite** en el directorio de datos de la app (vía plugin Tauri / sqlx o equivalente) |
| Schema | Alineado a [`docs/domain-model/`](../domain-model/) |
| Inferencia agente | API LLM remota con **contexto mínimo** por turno; verdad del dinero siempre local |
| Plataforma v1 | **macOS + Windows x64**; Linux diferido |

## Consecuencias

- Skill de desktop a instalar: Tauri (no Electron) — ver [agent-setup](../ux/agent-setup.md).
- Sin servidor de aplicación propio para el ledger; sin Postgres en la nube.
- Distribución: firmar/notarizar macOS; Windows beta sin code signing (SmartScreen manual) hasta certificado.
- Secrets IMAP: Keychain (macOS) / Credential Manager (Windows) vía `keyring` por target.
- **Auto-update:** `tauri-plugin-updater` + GitHub Releases (`latest.json`). Repo **público** en beta para descargas sin auth. Firma de updates con clave Tauri (`TAURI_SIGNING_PRIVATE_KEY` en CI); distinta del code signing Apple/Windows.
- El equipo debe aceptar Rust en el lado Tauri commands (superficie acotada: CRUD local + FS).
- Si Tauri bloquea un requisito crítico no previsto, reabrir ADR — no mezclar Electron "por si acaso".

## No decide (aún)

- Code signing Windows (OV/EV).
- Volver el repo a privado (implicaría CDN público para assets de update).

Proveedor LLM: cerrado en [ADR 002](./002-llm-openai-compatible.md).

## Diferido (explícito)

| Tema | A | Por qué |
|------|---|--------|
| Cifrado at-rest del SQLite | Fase 1+ | Scaffold valida I/O local primero; cifrado añade keychain/passphrase sin bloquear shell |
| Firmar / notarizar macOS | Canal de release | No hace falta para dev (`tauri dev` / build local) |
| Code signing Windows | Post-beta amigos | SmartScreen aceptable en círculo cerrado |
| Linux | Post-v1 | Audiencia beta es macOS + Windows |
