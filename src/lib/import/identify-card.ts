/**
 * Identifica una tarjeta de crédito en background (Tavily + LLM).
 * No abre el chat del agente.
 */
import { isConnectionConfigured } from "../agent/connections";
import { webSearch } from "../agent/environment";
import { jsonCompletion } from "../agent/json-completion";
import { hasUsableLlm } from "../agent/models";
import { updateInstrumentDeclaration } from "./accounts";

export type CardResearchStatus = "idle" | "running" | "ok" | "failed";

export type CardResearchResult =
  | {
      ok: true;
      productLabel: string;
      productContext: string;
    }
  | {
      ok: false;
      error: string;
      /** true = falta Tavily u otro setup; el retry puede abrir Ajustes. */
      needsSetup?: boolean;
    };

type CardJson = {
  productLabel?: string;
  productContext?: string;
};

export async function identifyCreditCard(input: {
  instrumentId: string;
  institution: string;
  productHint?: string | null;
}): Promise<CardResearchResult> {
  const hint = input.productHint?.trim() || null;
  const query = [
    `tarjeta de crédito ${input.institution}`,
    hint,
    "Colombia tasa de interés cuota de manejo beneficios",
  ]
    .filter(Boolean)
    .join(" ");

  if (!isConnectionConfigured("tavily")) {
    return {
      ok: false,
      needsSetup: true,
      error:
        "Búsqueda web sin configurar. Conecta Tavily en Ajustes → Integraciones.",
    };
  }
  if (!hasUsableLlm()) {
    return {
      ok: false,
      needsSetup: true,
      error:
        "No hay modelo listo. Conecta una API key en Ajustes → Conexiones.",
    };
  }

  try {
    const search = await webSearch(query);
    const sources = [
      search.answer ? `Resumen: ${search.answer}` : null,
      ...search.results.map(
        (r) => `${r.title}\n${r.url}\n${r.snippet}`,
      ),
    ]
      .filter(Boolean)
      .join("\n\n");

    if (!sources.trim()) {
      return {
        ok: false,
        error: "La búsqueda no trajo resultados útiles. Prueba de nuevo.",
      };
    }

    const parsed = (await jsonCompletion({
      system: `Eres un analista de productos financieros en Colombia.
A partir de resultados web, identifica la tarjeta de crédito más probable.
Responde SOLO JSON:
{
  "productLabel": "nombre comercial corto (ej. Visa Gold Bancolombia)",
  "productContext": "3–6 líneas en español simple: tasa (traduce jerga), cuota de manejo si aparece, 2–4 beneficios útiles, advertencias. Sin inventar cifras si no están en las fuentes; di 'no confirmado' si falta."
}`,
      userText: `Banco: ${input.institution}
Pista del usuario: ${hint ?? "(ninguna — elige el producto más común / Gold Visa si encaja)"}

Fuentes:
${sources.slice(0, 5000)}`,
    })) as CardJson;

    const productLabel =
      typeof parsed.productLabel === "string"
        ? parsed.productLabel.trim()
        : "";
    const productContext =
      typeof parsed.productContext === "string"
        ? parsed.productContext.trim()
        : "";

    if (!productLabel || !productContext) {
      return {
        ok: false,
        error: "No pude armar la ficha. Prueba de nuevo.",
      };
    }

    await updateInstrumentDeclaration(input.instrumentId, {
      productLabel,
      productContext,
    });

    return { ok: true, productLabel, productContext };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "La identificación falló",
    };
  }
}
