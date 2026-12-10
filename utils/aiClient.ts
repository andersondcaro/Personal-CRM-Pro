import { GoogleGenAI, Type, Schema } from "@google/genai";
import { PersonalTrainer } from "../types";

export interface AICallOptions {
  trainer: PersonalTrainer;
  systemInstruction?: string;
  prompt: string;
  images?: string[]; // Array of base64 data URLs
  responseSchema?: Schema; // For Gemini structured schema
  jsonPromptSchema?: string; // Human-readable/OpenAI schema string for other providers
  temperature?: number;
}

// Helper to extract JSON from a text block
export function extractJson(text: string): string {
  const firstIndex = Math.min(
    text.indexOf('{') !== -1 ? text.indexOf('{') : Infinity,
    text.indexOf('[') !== -1 ? text.indexOf('[') : Infinity
  );
  const lastIndex = Math.max(
    text.lastIndexOf('}'),
    text.lastIndexOf(']')
  );
  
  if (firstIndex !== Infinity && lastIndex !== -1 && lastIndex > firstIndex) {
    return text.substring(firstIndex, lastIndex + 1);
  }
  return text;
}

// Convert a base64 string to the inlineData format expected by Gemini API
const base64ToGenerativePart = (base64String: string, mimeType: string = "image/jpeg") => {
  const base64Data = base64String.split(',')[1] || base64String;
  return {
    inlineData: {
      data: base64Data,
      mimeType
    },
  };
};

export const callAI = async (options: AICallOptions): Promise<string> => {
  const { trainer, systemInstruction, prompt, images, responseSchema, jsonPromptSchema, temperature = 0 } = options;
  const apiKey = (trainer.geminiApiKey || "").trim();
  const provider = trainer.aiProvider || "gemini";

  if (!apiKey) {
    throw new Error("Chave da API não configurada. Por favor, adicione sua chave de API no seu Perfil.");
  }

  // Prepend unified AI personality if configured
  const userPersonality = (trainer.aiPersonality || "").trim();
  const effectiveSystemInstruction = userPersonality
    ? `[PERSONALIDADE E DIRETRIZES DA IA]:\n${userPersonality}${systemInstruction ? `\n\n[INSTRUÇÃO ESPECÍFICA DA TAREFA]:\n${systemInstruction}` : ''}`
    : systemInstruction;

  // --- 1. GEMINI PROVIDER ---
  if (provider === "gemini") {
    const ai = new GoogleGenAI({ apiKey });
    const model = trainer.aiModel || "gemini-3.6-flash";

    const parts: any[] = [];
    parts.push(prompt);

    if (images && images.length > 0) {
      for (const img of images) {
        if (img && img.startsWith('data:image')) {
          parts.push(base64ToGenerativePart(img));
        }
      }
    }

    const config: any = {
      temperature,
    };

    if (effectiveSystemInstruction) {
      config.systemInstruction = effectiveSystemInstruction;
    }

    if (responseSchema) {
      config.responseMimeType = "application/json";
      config.responseSchema = responseSchema;
    }

    const response = await ai.models.generateContent({
      model,
      contents: parts,
      config,
    });

    if (!response.text) {
      throw new Error("Não foi possível obter resposta da IA.");
    }
    return response.text;
  }

  // --- 2. OPENAI, GROK, OR CUSTOM COMPATIBLE PROVIDERS ---
  let baseUrl = (trainer.aiBaseUrl || "").trim();
  let defaultModel = "gpt-4o-mini";

  if (provider === "groq") {
    if (!baseUrl) baseUrl = "https://api.groq.com/openai/v1";
    defaultModel = "llama-3.2-11b-vision-preview";
  } else if (provider === "grok") {
    if (!baseUrl) baseUrl = "https://api.x.ai/v1";
    defaultModel = "grok-4.5";
  } else if (provider === "openai") {
    if (!baseUrl) baseUrl = "https://api.openai.com/v1";
    defaultModel = "gpt-4o-mini";
  }

  let model = (trainer.aiModel || "").trim() || defaultModel;

  // Remap legacy/unsupported/deprecated grok models automatically to grok-4.5
  if (provider === "grok" && (model === "grok-2-vision-latest" || model === "grok-2-vision-1212" || model.includes("grok-2"))) {
    model = "grok-4.5";
  }

  // Prepare standard OpenAI-compatible message payload
  const messages: any[] = [];

  if (effectiveSystemInstruction) {
    messages.push({
      role: "system",
      content: effectiveSystemInstruction
    });
  }

  // If there are images, build a content array (multimodal support)
  if (images && images.length > 0) {
    const contentArray: any[] = [
      {
        type: "text",
        text: prompt + (jsonPromptSchema ? `\n\nFormato JSON esperado:\n${jsonPromptSchema}` : "")
      }
    ];

    for (const img of images) {
      if (img) {
        contentArray.push({
          type: "image_url",
          image_url: {
            url: img.startsWith("data:") ? img : `data:image/jpeg;base64,${img}`
          }
        });
      }
    }

    messages.push({
      role: "user",
      content: contentArray
    });
  } else {
    // Text-only request
    messages.push({
      role: "user",
      content: prompt + (jsonPromptSchema ? `\n\nFormato JSON esperado:\n${jsonPromptSchema}` : "")
    });
  }

  const requestBody: any = {
    model,
    messages,
    temperature,
  };

  // If structured JSON output is requested, configure standard JSON mode if supported
  if (responseSchema || jsonPromptSchema) {
    requestBody.response_format = { type: "json_object" };
  }

  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    let errorDetails = "";
    try {
      const errJson = await response.json();
      errorDetails = JSON.stringify(errJson);
    } catch {
      errorDetails = await response.text();
    }

    const status = response.status;
    const errorStrLower = (errorDetails + " " + status).toLowerCase();

    let friendlyMessage = `Falha ao se comunicar com o provedor de IA (${provider}): Status ${status}.`;

    if (status === 403 || errorStrLower.includes("credit") || errorStrLower.includes("license") || errorStrLower.includes("purchase") || errorStrLower.includes("permission-denied") || errorStrLower.includes("permission_denied") || errorStrLower.includes("billing") || errorStrLower.includes("quota")) {
      if (provider === "grok") {
        friendlyMessage = `Erro de Créditos/Licença no Grok (Status ${status}): Sua chave de API é autêntica e válida, mas a sua conta ou time no console da xAI (https://console.x.ai) não possui créditos ativos, saldo ou licenças de uso. Por favor, acesse https://console.x.ai, adicione créditos/licença ou configure o faturamento da sua equipe antes de usar.`;
      } else if (provider === "groq") {
        friendlyMessage = `Erro de Limite/Saldo no Groq Cloud (Status ${status}): Sua chave de API está correta, mas sua conta atingiu o limite gratuito ou não possui fundos ativos. Por favor, adicione um cartão ou créditos no console do Groq.`;
      } else {
        friendlyMessage = `Erro de Faturamento/Saldo (${provider} - Status ${status}): A sua chave de API está ativa, mas a sua conta não possui saldo, créditos suficientes ou faturamento ativo. Por favor, recarregue seus créditos ou atualize os dados de pagamento no console do provedor.`;
      }
    } else if (status === 401 || errorStrLower.includes("unauthorized") || errorStrLower.includes("invalid_api_key") || errorStrLower.includes("invalid-api-key") || errorStrLower.includes("key_invalid") || errorStrLower.includes("invalid_key")) {
      friendlyMessage = `Chave de API Inválida (${provider} - Status ${status}): A chave de API configurada está incorreta ou foi revogada. Por favor, acesse seu Perfil e configure a chave de API correta.`;
    } else if (status === 429 || errorStrLower.includes("rate_limit") || errorStrLower.includes("too_many_requests") || errorStrLower.includes("rate-limit")) {
      friendlyMessage = `Limite de Requisições Excedido (${provider} - Status ${status}): Você enviou muitas requisições em um curto período de tempo ou atingiu sua cota de requisições do provedor de IA. Por favor, aguarde alguns instantes ou verifique seus limites.`;
    } else {
      friendlyMessage += ` Detalhes do erro: ${errorDetails}`;
    }

    throw new Error(friendlyMessage);
  }

  const data = await response.json();
  const reply = data?.choices?.[0]?.message?.content || "";
  
  if (!reply) {
    throw new Error(`Nenhum conteúdo retornado pelo provedor de IA (${provider}).`);
  }

  return reply;
};
