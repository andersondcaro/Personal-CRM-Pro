import { Type, Schema } from "@google/genai";
import { PersonalTrainer } from "../types";
import { callAI, extractJson } from "./aiClient";

export interface ExtractedReceipt {
  description: string;
  amount: number;
  date: string;
}

export const analyzeReceiptImage = async (
    trainer: PersonalTrainer,
    receiptImage: string
): Promise<ExtractedReceipt> => {
    if (!receiptImage || !receiptImage.startsWith('data:image')) {
        throw new Error("Nenhuma imagem de recibo válida fornecida.");
    }

    const systemInstruction = "Atue como um assistente de contabilidade para personal trainers. Você receberá uma imagem de um recibo, nota fiscal, comprovante de transferência ou fatura.";
    const prompt = "Analise a imagem e extraia os dados principais da despesa. Caso a data não seja especificada ou não possa ser encontrada, use a data de hoje. Se o valor total não puder ser encontrado com certeza, tente encontrar o valor mais alto ou de pagamento.";

    const responseSchema: Schema = {
        type: Type.OBJECT,
        properties: {
            description: { type: Type.STRING, description: "Uma descrição clara e curta (máximo de 5 palavras) do gasto, ex: 'Abastecimento Combustível', 'Aluguel Equipamentos', 'Conta de Energia', 'Anúncios Instagram'." },
            amount: { type: Type.NUMBER, description: "Valor total do recibo/gasto como um número de ponto flutuante positivo (ex: 150.45)." },
            date: { type: Type.STRING, description: "Data do recibo ou gasto no formato YYYY-MM-DD. Se não encontrar, use a data de hoje." }
        },
        required: ["description", "amount", "date"]
    };

    const jsonPromptSchema = `{
    "description": "Nome ou descrição do gasto",
    "amount": 123.45,
    "date": "YYYY-MM-DD"
}`;

    try {
        const text = await callAI({
            trainer,
            systemInstruction,
            prompt,
            images: [receiptImage],
            responseSchema,
            jsonPromptSchema,
            temperature: 0
        });

        const jsonText = extractJson(text);
        return JSON.parse(jsonText);
    } catch (error: any) {
        console.error("AI Receipt Extraction Error:", error);
        if (error?.status === 429 || error?.message?.includes("quota")) {
            throw new Error("Limite de cota da API excedido. Verifique seu plano e detalhes de faturamento.");
        }
        throw new Error("Falha ao comunicar com a IA: " + (error.message || error));
    }
};
