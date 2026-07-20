import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

/**
 * HTTP vía Rust (sin CORS del webview). En browser puro cae a fetch nativo.
 */
export async function agentFetch(
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await tauriFetch(url, init);
  } catch {
    return fetch(url, init);
  }
}
