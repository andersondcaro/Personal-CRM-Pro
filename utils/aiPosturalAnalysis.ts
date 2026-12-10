import { PersonalTrainer } from "../types";
import { callAI } from "./aiClient";

export const analyzePosturalImages = async (
    trainer: PersonalTrainer,
    images: { front?: string; back?: string; right?: string; left?: string }
): Promise<string> => {
    const systemInstruction = `Sua tarefa é analisar o posturograma (fotos em vista anterior, posterior e laterais) e gerar a avaliação biomecânica, postural e as condutas técnicas.
Aplique integralmente o tom de voz, estilo relacional, comportamento emocional e conduta técnica (fisioterapia, gerontologia, reabilitação motora funcional ou biomecânica de alta performance) definidos na Personalidade do Profissional.`;

    const promptParts = [
        "Avalie cuidadosamente as imagens do posturograma fornecidas e crie um relatório clínico e orientativo dos achados (ex: assimetrias de ombro/pélvis, escoliose, hiperlordose, projeção de cabeça, estabilização do core) e trace os objetivos posturais e condutas biomecânicas.",
        "ADOTE FIELMENTE A PERSONALIDADE, O TOM DE VOZ E A VISÃO TÉCNICA DEFINIDOS NO SEU PERFIL DE IA.",
        "SEJA EXTREMAMENTE OBJETIVO E DIRETO. USE APENAS TEXTO PURO. NÃO USE MARKDOWN. NÃO USE ASTERISCOS (** ou *) E NÃO USE HASHES (#).",
        "Para os títulos de seções, use apenas LETRAS MAIÚSCULAS no texto (ex: VISTA ANTERIOR:, VISTA POSTERIOR:, OBJETIVOS POSTURAIS E CONDUTAS BIOMECÂNICAS:).",
        "Use um formato limpo, espaçado e fácil de ler, sem formatações especiais, apenas hifens (-) para criar listas de pontos."
    ];

    const inputImages: string[] = [];
    if (images.front && images.front.startsWith('data:image')) {
        promptParts.push("Visão Anterior adicionada.");
        inputImages.push(images.front);
    }
    if (images.back && images.back.startsWith('data:image')) {
        promptParts.push("Visão Posterior adicionada.");
        inputImages.push(images.back);
    }
    if (images.right && images.right.startsWith('data:image')) {
        promptParts.push("Visão Lateral Direita adicionada.");
        inputImages.push(images.right);
    }
    if (images.left && images.left.startsWith('data:image')) {
        promptParts.push("Visão Lateral Esquerda adicionada.");
        inputImages.push(images.left);
    }

    if (inputImages.length === 0) {
        throw new Error("Nenhuma imagem válida fornecida para análise.");
    }

    const prompt = promptParts.join("\n");

    try {
        let text = await callAI({
            trainer,
            systemInstruction,
            prompt,
            images: inputImages,
            temperature: 0.2
        });
        
        // Strip markdown formatting characters just in case
        text = text.replace(/[*#_]/g, ''); 
        return text;
    } catch (error: any) {
        console.error("AI Postural Analysis Error:", error);
        if (error?.status === 429 || error?.message?.includes("quota")) {
            throw new Error("Limite de cota da API excedido. Verifique seu plano e detalhes de faturamento.");
        }
        throw new Error("Falha ao comunicar com a IA: " + (error.message || error));
    }
};
