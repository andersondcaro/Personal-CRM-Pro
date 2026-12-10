import { Type, Schema } from "@google/genai";
import { PersonalTrainer } from "../types";
import { callAI, extractJson } from "./aiClient";

export const analyzePhysicalSheetImage = async (
    trainer: PersonalTrainer,
    sheetImage: string
): Promise<any[]> => {
    if (!sheetImage || !sheetImage.startsWith('data:image')) {
        throw new Error("Nenhuma imagem válida da ficha fornecida.");
    }

    const systemInstruction = "Atue como um avaliador físico experiente. Você receberá uma foto de uma ficha de avaliação antropométrica.";
    const prompt = `Muitas vezes, a ficha possui múltiplas colunas de dados para a mesma pessoa, representando avaliações em datas diferentes.
Extraia TODOS os conjuntos de medidas (data da avaliação, peso, altura, perimetros, dobras cutâneas e percentual de gordura) presentes na imagem.
Retorne um ARRAY de objetos JSON, onde cada objeto representa uma coluna de avaliação (uma data). Use null para campos não encontrados.`;

    const assessmentSchema: Schema = {
        type: Type.OBJECT,
        properties: {
            date: { type: Type.STRING, description: "Data da avaliação no formato YYYY-MM-DD. Tente inferir a data. Se não houver, crie uma data aproximada ou use null." },
            weight: { type: Type.NUMBER, description: "Peso em kg" },
            height: { type: Type.NUMBER, description: "Altura em cm" },
            chest: { type: Type.NUMBER, description: "Perímetro do Tórax em cm" },
            waist: { type: Type.NUMBER, description: "Perímetro da Cintura em cm" },
            abdomen: { type: Type.NUMBER, description: "Perímetro do Abdômen em cm" },
            hips: { type: Type.NUMBER, description: "Perímetro do Quadril em cm" },
            rightArmRelaxed: { type: Type.NUMBER, description: "Perímetro do Braço Direito Relaxado em cm" },
            leftArmRelaxed: { type: Type.NUMBER, description: "Perímetro do Braço Esquerdo Relaxado em cm" },
            rightThigh: { type: Type.NUMBER, description: "Perímetro da Coxa Direita em cm" },
            leftThigh: { type: Type.NUMBER, description: "Perímetro da Coxa Esquerda em cm" },
            rightCalf: { type: Type.NUMBER, description: "Perímetro da Panturrilha Direita em cm" },
            leftCalf: { type: Type.NUMBER, description: "Perímetro da Panturrilha Esquerda em cm" },
            triceps: { type: Type.NUMBER, description: "Dobra Cutânea do Tríceps em mm" },
            subscapular: { type: Type.NUMBER, description: "Dobra Cutânea Subescapular em mm" },
            midaxillary: { type: Type.NUMBER, description: "Dobra Cutânea Axilar Média em mm" },
            suprailiac: { type: Type.NUMBER, description: "Dobra Cutânea Suprailíaca em mm" },
            abdominalSkinfold: { type: Type.NUMBER, description: "Dobra Cutânea Abdominal em mm" },
            thighSkinfold: { type: Type.NUMBER, description: "Dobra Cutânea da Coxa em mm" },
            calfSkinfold: { type: Type.NUMBER, description: "Dobra Cutânea da Panturrilha em mm" },
            bodyFatPercentage: { type: Type.NUMBER, description: "Percentual de Gordura (%) se estiver calculado na ficha." }
        },
    };

    const responseSchema: Schema = {
        type: Type.ARRAY,
        items: assessmentSchema,
        description: "Lista de avaliações extraídas da ficha"
    };

    // Human-readable schema for non-Gemini providers
    const jsonPromptSchema = `[
  {
    "date": "YYYY-MM-DD (ou null)",
    "weight": 70.5,
    "height": 175.0,
    "chest": 95.2,
    "waist": 80.0,
    "abdomen": 85.5,
    "hips": 98.0,
    "rightArmRelaxed": 32.5,
    "rightArmFlexed": 35.0,
    "rightThigh": 55.0,
    "rightCalf": 38.0,
    "triceps": 12.0,
    "subscapular": 15.0,
    "midaxillary": 10.0,
    "suprailiac": 14.0,
    "abdominalSkinfold": 18.0,
    "thighSkinfold": 16.0,
    "bodyFatPercentage": 14.5
  }
]`;

    try {
        const text = await callAI({
            trainer,
            systemInstruction,
            prompt,
            images: [sheetImage],
            responseSchema,
            jsonPromptSchema,
            temperature: 0
        });

        const jsonText = extractJson(text);
        return JSON.parse(jsonText);
    } catch (error: any) {
        console.error("AI Physical Sheet Extraction Error:", error);
        if (error?.status === 429 || error?.message?.includes("quota")) {
            throw new Error("Limite de cota da API excedido. Verifique seu plano e detalhes de faturamento.");
        }
        throw new Error("Falha ao comunicar com a IA: " + (error.message || error));
    }
};
