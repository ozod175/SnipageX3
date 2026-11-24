import type { AiModelInfo, AiRunInput, AiStatus } from "../../shared/types";
import { getAiApiKey, getSettings } from "./settings-service";
import { buildSystemPrompt } from "../../shared/prompts";
import { loadPromptSections } from "./prompts-service";
import { buildGlossaryBlock } from "./glossary-service";
import { net } from "electron";

const STATUS_TIMEOUT_MS = 6000;
const MODELS_TIMEOUT_MS = 8000;
const RUN_TIMEOUT_MS = 120000;

/** Forma de respuesta de la API de Groq (compatible con OpenAI). */
interface GroqChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string; code?: string };
}

interface GroqModelsResponse {
  data?: Array<{ id?: string; owned_by?: string; context_window?: number }>;
  error?: { message?: string };
}

export async function getAiStatus(): Promise<AiStatus> {
  const settings = await getSettings();
  if (!settings.aiEnabled) {
    return { available: false, model: settings.aiModel, message: "El Asistente IA está desactivado en Configuración." };
  }

  const apiKey = await getAiApiKey();
  if (!apiKey) {
    return {
      available: false,
      model: settings.aiModel,
      message: "Falta configurar la API Key de Groq. Consíguela en https://console.groq.com y pégala en Configuración."
    };
  }

  try {
    const response = await net.fetch(joinUrl(settings.aiBaseUrl, "/models"), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS)
    });
    if (response.status === 401) {
      return { available: false, model: settings.aiModel, message: "La API Key de Groq no es válida (401). Revísala en Configuración." };
    }
    if (!response.ok) {
      return { available: false, model: settings.aiModel, message: `Groq respondió con un error (${response.status}).` };
    }
    const data = (await response.json()) as GroqModelsResponse;
    const ids = (data.data ?? []).map((item) => item.id).filter((id): id is string => Boolean(id));
    if (ids.length && !ids.includes(settings.aiModel)) {
      return {
        available: false,
        model: settings.aiModel,
        message: `El modelo "${settings.aiModel}" no está disponible en tu cuenta de Groq. Elige otro en Configuración.`
      };
    }
    return { available: true, model: settings.aiModel, message: `Listo. Usando el modelo "${settings.aiModel}" en Groq.` };
  } catch {
    return {
      available: false,
      model: settings.aiModel,
      message: `No se pudo conectar con Groq en ${settings.aiBaseUrl}. Comprueba tu conexión a internet.`
    };
  }
}

/** Lista los modelos disponibles para la API Key configurada, consultando GET {aiBaseUrl}/models. */
export async function listAiModels(): Promise<AiModelInfo[]> {
  const settings = await getSettings();
  const apiKey = await getAiApiKey();
  if (!apiKey) throw new Error("Configura primero la API Key de Groq para poder listar los modelos disponibles.");

  let response: Response;
  try {
    response = await net.fetch(joinUrl(settings.aiBaseUrl, "/models"), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(MODELS_TIMEOUT_MS)
    });
  } catch {
    throw new Error(`No se pudo conectar con ${settings.aiBaseUrl} para listar los modelos.`);
  }

  const data = (await response.json().catch(() => ({}))) as GroqModelsResponse;
  if (!response.ok) {
    if (response.status === 401) throw new Error("La API Key de Groq no es válida (401).");
    throw new Error(data.error?.message || `Groq devolvió un error al listar los modelos (${response.status}).`);
  }

  return (data.data ?? [])
    .filter((item): item is { id: string; owned_by?: string; context_window?: number } => Boolean(item.id))
    .map((item) => ({ id: item.id, ownedBy: item.owned_by, contextWindow: item.context_window }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export async function runAiAction(input: AiRunInput): Promise<{ output: string }> {
  const settings = await getSettings();
  if (!settings.aiEnabled) throw new Error("El Asistente IA está desactivado. Actívalo en Configuración.");
  if (!input.code || !input.code.trim()) throw new Error("No hay código para analizar.");

  const apiKey = await getAiApiKey();
  if (!apiKey) throw new Error("Falta configurar la API Key de Groq en Configuración.");

  // Se lee el fichero de instrucciones en cada petición: los cambios externos se aplican al momento.
  // Si no se puede cargar, lanza un error comprensible (no se llega a llamar a Groq).
  const sections = await loadPromptSections();
  // Glosario (glosario.md): solo las entradas relevantes para ESTE código y dentro del máximo de caracteres.
  // Nunca falla: si no hay glosario, la petición sigue igual que antes. Orden final: BASE + glosario + acción.
  const glossaryBlock = await buildGlossaryBlock(input.code);
  const systemPrompt = buildSystemPrompt(sections, input.action, glossaryBlock);

  const userMessage = [
    input.title ? `Snippet: ${input.title}` : null,
    `Lenguaje: ${input.language}`,
    "Código:",
    "```",
    input.code,
    "```"
  ]
    .filter(Boolean)
    .join("\n");

  let response: Response;
  try {
    response = await net.fetch(joinUrl(settings.aiBaseUrl, "/chat/completions"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      signal: AbortSignal.timeout(RUN_TIMEOUT_MS),
      body: JSON.stringify({
        model: settings.aiModel,
        stream: false,
messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage }
        ]
      })
    });
  } catch (err) {
    console.error(err);
    throw new Error(`No se pudo conectar con Groq en ${settings.aiBaseUrl}. Comprueba tu conexión a internet.`);
  }

  const data = (await response.json().catch(() => ({}))) as GroqChatResponse;
  if (!response.ok) {
    const detail = data.error?.message || `Error HTTP ${response.status}`;
    if (response.status === 401) throw new Error("La API Key de Groq no es válida. Revísala en Configuración.");
    if (data.error?.code === "model_not_found" || /model.*not found|does not exist/i.test(detail)) {
      throw new Error(`El modelo "${settings.aiModel}" no existe o no está disponible en tu cuenta de Groq.`);
    }
    if (response.status === 429) throw new Error("Groq ha limitado las peticiones (429). Espera un momento y reinténtalo.");
    throw new Error(`Groq devolvió un error: ${detail}`);
  }

  const output = data.choices?.[0]?.message?.content?.trim();
  if (!output) throw new Error("Groq no devolvió ninguna respuesta.");
  return { output };
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}
