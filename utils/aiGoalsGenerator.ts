import { PersonalTrainer, PhysicalAssessment } from "../types";
import { callAI } from "./aiClient";

export const generatePersonalNotes = async (
    trainer: PersonalTrainer,
    data: Partial<PhysicalAssessment>,
    previousData?: PhysicalAssessment,
    studentName?: string
): Promise<string> => {
    const apiKey = (trainer.geminiApiKey || "").trim();
    if (!apiKey) return "";
    
    const systemInstruction = `Sua missão é atuar como a Inteligência Artificial oficial do Personal Trainer (espelhando 100% da sua personalidade, estilo relacional, tom de voz, autoridade e conduta técnica).

Você deve elaborar a "NOTA DO PERSONAL, RELATÓRIO E METAS DO ALUNO".

REGRAS RÍGIDAS DE SAÍDA:
1. TAMANHO MÁXIMO: O relatório/nota deve ter no MÁXIMO 15 LINHAS DE TEXTO.
2. PERSONALIDADE DO PROFISSIONAL: Adote integralmente os valores, estilo de escrita e orientação técnica definidos no perfil do trainer.
3. ESTRUTURA DO CONTEÚDO OBRIGATÓRIA (máximo 15 linhas):
   - AVALIAÇÃO ATUAL E POSTURAL: Resumo objetivo dos achados físicos e posturais atuais.
   - EVOLUÇÃO COMPARATIVA: Destaque a comparação com a avaliação anterior (se houver histórico) ou sinalize ponto de partida inicial.
   - METAS DE CURTO PRAZO: Objetivos para os próximos 30-45 dias (ex: focar na postura, aderência, reabilitação ou adaptação).
   - METAS DE MÉDIO PRAZO: Objetivos para os próximos 90 dias (ex: ganho de massa magra, redução de gordura, simetria muscular).
4. FORMATAÇÃO: Texto limpo, sem markdown, sem asteriscos (** ou *), sem cerquilhas (#). Utilize apenas LETRAS MAIÚSCULAS nos títulos das seções e hifens (-) para marcar tópicos.`;

    const prompt = `Aluno(a): ${studentName || 'Aluno'}
Idade: ${data.age || 'Não informada'}
Objetivo Principal Declarado: ${data.mainGoal || 'Não informado'}
Lesões/Restrições: ${data.injuries || 'Nenhuma'}

DADOS DA AVALIAÇÃO ATUAL (${data.date || 'Data Atual'}):
- Peso: ${data.weight || '-'} kg | Altura: ${data.height || '-'} cm | IMC: ${data.bmi || '-'}
- % Gordura Corporal: ${data.bodyFatPercentage || '-'}%
- Massa Magra: ${data.leanMass || '-'} kg | Massa Gorda: ${data.fatMass || '-'} kg
- Perímetros principais (cm): Cintura: ${data.waist || '-'}, Abdômen: ${data.abdomen || '-'}, Quadril: ${data.hips || '-'}, Braço Dir: ${data.rightArmRelaxed || '-'}, Braço Esq: ${data.leftArmRelaxed || '-'}, Coxa Dir: ${data.rightThigh || '-'}, Coxa Esq: ${data.leftThigh || '-'}, Panturrilha Dir: ${data.rightCalf || '-'}, Panturrilha Esq: ${data.leftCalf || '-'}
- Dobras Cutâneas (mm): Tricipital: ${data.triceps || '-'}, Subescapular: ${data.subscapular || '-'}, Axilar Média: ${data.midaxillary || '-'}, Suprailíaca: ${data.suprailiac || '-'}, Abdominal: ${data.abdominalSkinfold || '-'}, Coxa: ${data.thighSkinfold || '-'}, Panturrilha: ${data.calfSkinfold || '-'}
- Achados/Objetivos Posturais: ${data.posturalGoals || 'Sem observações posturais específicas'}

${previousData ? `DADOS DA AVALIAÇÃO ANTERIOR (${previousData.date}):
- Peso: ${previousData.weight} kg | % Gordura: ${previousData.bodyFatPercentage}%
- Massa Magra: ${previousData.leanMass} kg | Massa Gorda: ${previousData.fatMass} kg
- Perímetros: Abdômen: ${previousData.abdomen || '-'}cm, Cintura: ${previousData.waist || '-'}cm, Quadril: ${previousData.hips || '-'}cm` : 'Histórico: Primeira avaliação física cadastrada do aluno.'}

Gere agora o relatório de avaliação física/postural e notas do personal com metas de curto e médio prazo. LEMBRE-SE: LIMITE RIGOROSO DE NO MÁXIMO 15 LINHAS.`;

    try {
        let text = await callAI({
            trainer,
            systemInstruction,
            prompt,
            temperature: 0.3
        });
        
        // Strip any markdown formatting
        text = text.replace(/[*#_]/g, '');

        // Enforce maximum 15 lines if AI produces slightly more
        const lines = text.split('\n');
        if (lines.length > 15) {
            text = lines.slice(0, 15).join('\n');
        }

        return text;
    } catch (error) {
        console.error("AI Goals Generator Error:", error);
        return "";
    }
};

