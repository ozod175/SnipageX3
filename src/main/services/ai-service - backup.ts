import type { AiAction, AiModelInfo, AiRunInput, AiStatus } from "../../shared/types";
import { getAiApiKey, getSettings } from "./settings-service";
import { PKF_RULES } from "./base-ia";

const STATUS_TIMEOUT_MS = 6000;
const MODELS_TIMEOUT_MS = 8000;
const RUN_TIMEOUT_MS = 120000;

const SYSTEM_PROMPTS: Record<AiAction, string> = {
explain:
`Eres un experto en Sage X3 V12 y desarrollo 4GL bajo estándares profesionales de PKF.

Analiza el código proporcionado y explica de forma muy clara y breve:

1. Qué hace.
2. Cuál es el flujo principal.
3. Qué tablas, clases, funciones o variables relevantes utiliza.
4. Si detectas alguna parte especialmente importante o delicada.

Utiliza correctamente la terminología de Sage X3.
No inventes comportamientos que no puedan deducirse del código.
Si detectas algo que puede ser incorrecto, indícalo aparte como "Posible problema".

Responde en español y de forma concisa.`,

bugs:
`Eres un revisor senior de código Sage X3 V12 4GL bajo estándares PKF.

Analiza el código buscando:

1. Errores sintácticos o uso incorrecto del lenguaje Sage X3.
2. Posibles bugs funcionales.
3. Variables mal utilizadas o mal nombradas.
4. Problemas con clases, abreviaturas, lecturas o filtros.
5. Problemas con OK/GOK, $VERIF_CRE, errores y validaciones.
6. Bucles incorrectos o potencialmente infinitos.
7. Problemas de rendimiento.
8. Riesgos de datos, registros duplicados o modificaciones no controladas.
9. Incumplimientos de las convenciones PKF.

Para cada problema indica:

* Problema.
* Motivo.
* Gravedad: Alta / Media / Baja.
* Solución recomendada.

No inventes APIs ni comportamientos de Sage X3.
Si no encuentras problemas relevantes, dilo claramente.

Responde en español.`,

optimize:
`Eres un experto senior en optimización de Sage X3 V12 4GL y SQL bajo estándares PKF.

Optimiza únicamente cuando exista una mejora real.

Analiza:

1. Rendimiento.
2. Lecturas de tablas.
3. Filters y For.
4. Uso innecesario de bucles.
5. Accesos repetidos a datos.
6. Código duplicado.
7. Legibilidad y mantenibilidad.
8. Reutilización mediante FUNPROG.
9. Correcta utilización de clases y variables.
10. Cumplimiento de la nomenclatura PKF.

Mantén exactamente la funcionalidad original salvo que exista un bug.

Primero explica qué mejorarías y por qué.
Después muestra una versión optimizada solamente si la mejora está justificada.

No cambies código Sage X3 por sintaxis de otros lenguajes.
No inventes funciones estándar.

Responde en español.`,

docs:
`Eres un redactor técnico especializado en Sage X3 V12 y en los desarrollos 4GL de PKF.

Genera documentación breve y útil para el código proporcionado.

Incluye:

* Objetivo.
* Funcionamiento.
* Parámetros.
* Variables relevantes.
* Tablas/clases utilizadas.
* Funciones o subprogramas llamados.
* Validaciones importantes.
* Posibles efectos secundarios.
* Ejemplo de uso si resulta útil.

Respeta la terminología y nomenclatura PKF.
No inventes información que no pueda deducirse del código.

La documentación debe ser clara, técnica y concisa, en español.`
};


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
    const response = await fetch(joinUrl(settings.aiBaseUrl, "/models"), {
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
    response = await fetch(joinUrl(settings.aiBaseUrl, "/models"), {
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
    response = await fetch(joinUrl(settings.aiBaseUrl, "/chat/completions"), {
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
  {
    role: "system",
    content: `${PKF_RULES}

${SYSTEM_PROMPTS[input.action]}`
  },
  {
    role: "user",
    content: userMessage
  }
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
