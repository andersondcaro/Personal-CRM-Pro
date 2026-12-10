import { PersonalTrainer, PhysicalAssessment, Student } from "../types";
import { callAI } from "./aiClient";

export const generateComparativeFeedback = async (
    trainer: PersonalTrainer,
    current: PhysicalAssessment,
    previous: PhysicalAssessment,
    student: Student
): Promise<string> => {
    const apiKey = (trainer.geminiApiKey || "").trim();
    if (!apiKey) {
        return "";
    }
    
    const systemInstruction = `Sua tarefa é gerar um feedback comparativo de evolução entre a avaliação física anterior e a atual do aluno.
Aplique integralmente o tom de voz, estilo relacional, comportamento emocional e conduta técnica do perfil profissional do trainer.`;
    
    const prompt = `Você está analisando o progresso do aluno ${student.name}.
Aqui estão os dados da avaliação ANTERIOR (${previous.date}):
Peso: ${previous.weight}kg
% Gordura: ${previous.bodyFatPercentage}%
Massa Magra: ${previous.leanMass}kg
Massa Gorda: ${previous.fatMass}kg
Tórax: ${previous.chest}cm
Cintura: ${previous.waist}cm
Abdômen: ${previous.abdomen}cm

Aqui estão os dados da avaliação ATUAL (${current.date}):
Peso: ${current.weight}kg
% Gordura: ${current.bodyFatPercentage}%
Massa Magra: ${current.leanMass}kg
Massa Gorda: ${current.fatMass}kg
Tórax: ${current.chest}cm
Cintura: ${current.waist}cm
Abdômen: ${current.abdomen}cm

Com base nos dados acima e de acordo com as diretrizes da sua personalidade, forneça um feedback curto, objetivo e muito encorajador (máximo de 4-5 frases curtas em texto corrido) comparando a evolução, destacando os pontos positivos e dando uma recomendação geral para os próximos passos. Não use listas, apenas texto fluido.`;

    try {
        const text = await callAI({
            trainer,
            systemInstruction,
            prompt,
            temperature: 0.3
        });
        return text || "";
    } catch (error) {
        console.error("Comparative Feedback Error:", error);
        return "";
    }
};
