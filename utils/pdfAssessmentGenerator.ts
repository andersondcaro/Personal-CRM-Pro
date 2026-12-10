import { jsPDF } from "jspdf";
import { Student, PhysicalAssessment, PersonalTrainer } from "../types";
import { generateComparativeFeedback } from "./aiComparativeAnalysis";
import { renderMarkdownText } from "./pdfRendererHelpers";

export const generateAssessmentPDF = async (
    assessmentHistory: PhysicalAssessment[],
    student: Student,
    trainer: PersonalTrainer
) => {
    // Current assessment is always index 0 if sorted desc
    const assessment = assessmentHistory[0];
    const previousAssessment = assessmentHistory.length > 1 ? assessmentHistory[1] : undefined;

    let comparativeFeedback = "";
    if (previousAssessment && trainer.geminiApiKey) {
        comparativeFeedback = await generateComparativeFeedback(trainer, assessment, previousAssessment, student);
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;
    
    const primaryColor = [15, 23, 42]; // slate-900
    const accentColor = [16, 185, 129]; // emerald-500
    const textColor = [51, 65, 85]; // slate-700
    
    // ==========================================
    // PÁGINA 1 - FOTOS E DADOS GERAIS
    // ==========================================
    let currentY = 20;

    // Cabeçalho
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(0, 0, pageWidth, 40, 'F');
    doc.setTextColor(255, 255, 255);
    
    // Left: Document title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("AVALIAÇÃO FÍSICA E POSTURAL", 14, 25);
    
    // Right: Trainer logo or name
    if (trainer.logo) {
        try {
            doc.addImage(trainer.logo, 'JPEG', pageWidth - 44, 5, 30, 30);
        } catch (e) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(16);
            doc.text(trainer.name.toUpperCase(), pageWidth - 14, 25, { align: "right" });
        }
    } else {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(16);
        doc.text(trainer.name.toUpperCase(), pageWidth - 14, 25, { align: "right" });
    }

    currentY = 50;

    // Dados Gerais (Anamnese)
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("DADOS GERAIS E ANAMNESE", 14, currentY);
    currentY += 8;

    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(textColor[0], textColor[1], textColor[2]);
    doc.text(`Aluno(a): ${student.name.toUpperCase()}`, 14, currentY);
    doc.text(`Data: ${assessment.date}`, pageWidth - 14, currentY, { align: "right" });
    
    currentY += 7;
    doc.setFont("helvetica", "normal");
    doc.text(`Idade: ${assessment.age || "N/A"} anos`, 14, currentY);
    doc.text(`Objetivo Principal: ${assessment.mainGoal || "Não informado"}`, 70, currentY);
    currentY += 7;
    doc.text(`Lesões/Dores/Restrições: ${assessment.injuries || "Nenhuma"}`, 14, currentY);
    
    currentY += 15;

    // Posturograma
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("POSTUROGRAMA E ANÁLISE VISUAL", 14, currentY);
    
    currentY += 10;

    const maxBoxWidth = 56;
    const maxBoxHeight = 85;
    const gapX = 7;
    const startX = 14 + (182 - (maxBoxWidth * 3 + gapX * 2)) / 2; // Centered
    
    const photos = [
        { title: "VISTA ANTERIOR", url: assessment.frontPhotoUrl },
        { title: "VISTA POSTERIOR", url: assessment.backPhotoUrl },
        { title: "VISTA LATERAL", url: assessment.rightSidePhotoUrl || assessment.leftSidePhotoUrl }
    ];
    
    const addPhoto = (x: number, y: number, photo: { title: string, url?: string }) => {
        doc.setDrawColor(200, 200, 200);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(x, y, maxBoxWidth, maxBoxHeight, 2, 2, 'FD');
            
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(100, 100, 100);
            
        if (photo.url && photo.url.startsWith('data:image')) {
            try {
                const props = doc.getImageProperties(photo.url);
                const imgRatio = props.width / props.height;
                const boxRatio = (maxBoxWidth - 4) / (maxBoxHeight - 4);
                
                let renderWidth = maxBoxWidth - 4;
                let renderHeight = maxBoxHeight - 4;
                
                if (imgRatio > boxRatio) {
                    renderHeight = (maxBoxWidth - 4) / imgRatio;
                } else {
                    renderWidth = (maxBoxHeight - 4) * imgRatio;
                }
                
                const offsetX = (maxBoxWidth - renderWidth) / 2;
                const offsetY = (maxBoxHeight - renderHeight) / 2;
                
                doc.addImage(photo.url, 'JPEG', x + offsetX, y + offsetY, renderWidth, renderHeight);
            } catch (e) {
                doc.text("Erro ao carregar imagem", x + maxBoxWidth/2, y + maxBoxHeight/2, { align: "center" });
            }
        } else {
            doc.text("FOTO NÃO ENVIADA", x + maxBoxWidth/2, y + maxBoxHeight/2, { align: "center" });
        }
            
        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(x, y + maxBoxHeight, maxBoxWidth, 8, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(8);
        doc.text(photo.title, x + maxBoxWidth/2, y + maxBoxHeight + 5, { align: "center" });
    };

    photos.forEach((photo, index) => {
        addPhoto(startX + (maxBoxWidth + gapX) * index, currentY, photo);
    });

    currentY += maxBoxHeight + 15;

    // LAUDO POSTURAL (Moved to Page 1 since we have space)
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.setFontSize(14);
    doc.text("ACHADOS CLÍNICOS E OBJETIVOS POSTURAIS", 14, currentY);
    currentY += 8;
    
    const posturalRawText = assessment.posturalGoals || "Nenhum objetivo postural registrado.";
    currentY = renderMarkdownText(doc, posturalRawText, 14, currentY, pageWidth - 28, 10, 5);
    
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text("Avaliação gerada por PT Manager Pro", pageWidth/2, pageHeight - 10, { align: "center" });

    // ==========================================
    // PÁGINA 2 - COMPOSIÇÃO E ANTROPOMETRIA
    // ==========================================
    doc.addPage();
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(0, 0, pageWidth, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("COMPOSIÇÃO CORPORAL E RESULTADOS", 14, 13);
    
    currentY = 30;
    
    // Métricas Principais (Cards)
    const cardWidth = (pageWidth - 28 - 9) / 4;
    const metrics = [
        { label: "PESO TOTAL", value: `${assessment.weight || 0} kg` },
        { label: "% GORDURA", value: `${assessment.bodyFatPercentage || 0}%` },
        { label: "MASSA MAGRA", value: `${assessment.leanMass || 0} kg` },
        { label: "MASSA GORDA", value: `${assessment.fatMass || 0} kg` }
    ];

    metrics.forEach((m, i) => {
        const x = 14 + (cardWidth + 3) * i;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(x, currentY, cardWidth, 20, 2, 2, 'FD');
            
        doc.setFontSize(8.5);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(100, 116, 139);
        doc.text(m.label, x + cardWidth/2, currentY + 6.5, { align: "center" });
            
        doc.setFontSize(13);
        doc.setTextColor(15, 23, 42);
        doc.text(m.value, x + cardWidth/2, currentY + 14.5, { align: "center" });
    });
    
    currentY += 25;
    
    // Análise visual de composição
    doc.setFontSize(12.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("ANÁLISE DE COMPOSIÇÃO", 14, currentY);
    
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(textColor[0], textColor[1], textColor[2]);
    doc.text("Evolução % Gordura", 14, currentY + 7);
    
    const maxBarW = 60;
    doc.setFillColor(241, 245, 249); // ultra clean light gray
    doc.rect(14, currentY + 10, maxBarW, 3.5, 'F'); // 3.5mm height for a highly modern slim bar
    
    const fatPct = assessment.bodyFatPercentage || 0;
    let barColor = [34, 197, 94]; // Green
    if (fatPct > 25) barColor = [239, 68, 68]; // Red
    else if (fatPct > 18) barColor = [234, 179, 8]; // Yellow
    
    doc.setFillColor(barColor[0], barColor[1], barColor[2]);
    const fillW = Math.min(maxBarW, (fatPct / 40) * maxBarW);
    doc.rect(14, currentY + 10, fillW, 3.5, 'F');
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(barColor[0], barColor[1], barColor[2]);
    doc.text(`${fatPct}%`, 14 + fillW + 2, currentY + 13);
    
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(textColor[0], textColor[1], textColor[2]);
    doc.text("Proporção Massa (Magra x Gorda)", 100, currentY + 7);
    
    const totalMass = (assessment.leanMass || 0) + (assessment.fatMass || 0);
    const leanRatio = totalMass > 0 ? (assessment.leanMass || 0) / totalMass : 0;
    
    const propW = 90;
    doc.setFillColor(16, 185, 129); // Emerald green for lean
    doc.rect(100, currentY + 10, propW * leanRatio, 3.5, 'F');
    doc.setFillColor(249, 115, 22); // Orange for fat
    doc.rect(100 + (propW * leanRatio), currentY + 10, propW * (1 - leanRatio), 3.5, 'F');
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(16, 185, 129);
    doc.text(`${(leanRatio * 100).toFixed(1)}% Magra`, 100, currentY + 17.5);
    doc.setTextColor(249, 115, 22);
    doc.text(`${((1 - leanRatio) * 100).toFixed(1)}% Gorda`, 100 + propW, currentY + 17.5, { align: "right" });
    
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    currentY += 27;
    
    // Tabela de Perimetria e Dobras
    doc.setFontSize(12.5);
    doc.setFont("helvetica", "bold");
    doc.text("PERIMETRIA E DOBRAS CUTÂNEAS", 14, currentY);
    
    currentY += 5;
    
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(14, currentY, pageWidth - 28, 5.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.5);
    doc.text("MEDIDA", 20, currentY + 3.8);
    doc.text("ATUAL", 90, currentY + 3.8);
    doc.text("ANTERIOR", 130, currentY + 3.8);
    doc.text("VARIAÇÃO", 170, currentY + 3.8);
    
    currentY += 5.5;
    
    const rows = [
        { label: "Tórax (cm)", current: assessment.chest, prev: previousAssessment?.chest },
        { label: "Cintura (cm)", current: assessment.waist, prev: previousAssessment?.waist },
        { label: "Abdômen (cm)", current: assessment.abdomen, prev: previousAssessment?.abdomen },
        { label: "Quadril (cm)", current: assessment.hips, prev: previousAssessment?.hips },
        { label: "Braço Dir. Rel. (cm)", current: assessment.rightArmRelaxed, prev: previousAssessment?.rightArmRelaxed },
        { label: "Braço Esq. Rel. (cm)", current: assessment.leftArmRelaxed, prev: previousAssessment?.leftArmRelaxed },
        { label: "Coxa Dir. (cm)", current: assessment.rightThigh, prev: previousAssessment?.rightThigh },
        { label: "Coxa Esq. (cm)", current: assessment.leftThigh, prev: previousAssessment?.leftThigh },
        { label: "Panturrilha Dir. (cm)", current: assessment.rightCalf, prev: previousAssessment?.rightCalf },
        { label: "Panturrilha Esq. (cm)", current: assessment.leftCalf, prev: previousAssessment?.leftCalf },
        { label: "Tríceps (mm)", current: assessment.triceps, prev: previousAssessment?.triceps },
        { label: "Subescapular (mm)", current: assessment.subscapular, prev: previousAssessment?.subscapular },
        { label: "Axilar Média (mm)", current: assessment.midaxillary, prev: previousAssessment?.midaxillary },
        { label: "Suprailíaca (mm)", current: assessment.suprailiac, prev: previousAssessment?.suprailiac },
        { label: "Abdominal (mm)", current: assessment.abdominalSkinfold, prev: previousAssessment?.abdominalSkinfold },
        { label: "Coxa (mm)", current: assessment.thighSkinfold, prev: previousAssessment?.thighSkinfold },
        { label: "Panturrilha (mm)", current: assessment.calfSkinfold, prev: previousAssessment?.calfSkinfold },
    ];
    
    doc.setTextColor(51, 65, 85);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    
    rows.forEach((row, index) => {
        if (index % 2 === 0) {
            doc.setFillColor(248, 250, 252);
            doc.rect(14, currentY, pageWidth - 28, 5.5, 'F');
        }
            
        doc.text(row.label, 20, currentY + 3.8);
        doc.text(row.current?.toString() || "-", 90, currentY + 3.8);
        doc.text(row.prev?.toString() || "-", 130, currentY + 3.8);
            
        let delta = "-";
        let deltaColor = [51, 65, 85];
        if (row.current && row.prev) {
            const diff = row.current - row.prev;
            delta = diff > 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1);
            if (diff > 0) deltaColor = [220, 38, 38]; // Red
            if (diff < 0) deltaColor = [22, 163, 74]; // Green
        }
            
        doc.setTextColor(deltaColor[0], deltaColor[1], deltaColor[2]);
        doc.setFont("helvetica", "bold");
        doc.text(delta, 170, currentY + 3.8);
        doc.setTextColor(51, 65, 85);
        doc.setFont("helvetica", "normal");
            
        currentY += 5.5;
    });
    
    currentY += 7;

    // Gráfico de Evolução (Últimas 3 avaliações)
    const historyToPlot = assessmentHistory.slice(0, 3).reverse(); // Oldest first
    if (historyToPlot.length > 1) {
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(12.5);
        doc.text("EVOLUÇÃO: MASSA MUSCULAR X GORDURA", 14, currentY);
        
        // Coloca a legenda de forma super discreta e elegante alinhada à direita do título
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text("Verde: Massa Magra  |  Laranja: Massa Gorda", pageWidth - 14, currentY, { align: "right" });
        
        currentY += 6;
        
        // Desenha gráfico de barras elegante e clean
        const chartWidth = pageWidth - 28;
        const chartHeight = 25; // Shorter chart height for modern look
        const chartX = 14;
        const chartY = currentY;
        
        // Eixos discretos
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(chartX, chartY, chartX, chartY + chartHeight); // Eixo Y
        doc.line(chartX, chartY + chartHeight, chartX + chartWidth, chartY + chartHeight); // Eixo X
        
        // Encontra o maior valor de massa para a escala
        let maxMass = 0;
        historyToPlot.forEach(a => {
            const lean = a.leanMass || 0;
            const fat = a.fatMass || 0;
            if (lean > maxMass) maxMass = lean;
            if (fat > maxMass) maxMass = fat;
        });
        maxMass = Math.ceil(maxMass / 10) * 10; // Arredonda para cima múltiplo de 10
        if (maxMass === 0) maxMass = 100;
 
        // Linhas de grade e valores do eixo Y
        doc.setFontSize(7.5);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(148, 163, 184);
        for(let i = 0; i <= 4; i++) {
            const val = (maxMass / 4) * i;
            const yPos = chartY + chartHeight - (val / maxMass) * chartHeight;
            doc.text(`${val.toFixed(0)}kg`, chartX - 2.5, yPos + 1.5, { align: "right" });
            
            // Linha horizontal pontilhada/suave
            doc.setDrawColor(241, 245, 249);
            doc.line(chartX, yPos, chartX + chartWidth, yPos);
        }
 
        // Desenha as Barras (Sleek/Thin)
        const numItems = historyToPlot.length;
        const groupWidth = chartWidth / numItems;
        const barWidth = 8; // Slightly thicker bar for better proportion (was 7)
 
        historyToPlot.forEach((a, index) => {
            const lean = a.leanMass || 0;
            const fat = a.fatMass || 0;
            
            const groupX = chartX + (index * groupWidth) + (groupWidth / 2);
            
            // Barra de Massa Magra
            const leanHeight = (lean / maxMass) * chartHeight;
            doc.setFillColor(16, 185, 129); // Esmeralda
            doc.rect(groupX - barWidth - 0.5, chartY + chartHeight - leanHeight, barWidth, leanHeight, 'F');
            
            // Barra de Massa Gorda
            const fatHeight = (fat / maxMass) * chartHeight;
            doc.setFillColor(249, 115, 22); // Laranja
            doc.rect(groupX + 0.5, chartY + chartHeight - fatHeight, barWidth, fatHeight, 'F');
            
            // Data da avaliação embaixo
            doc.setTextColor(100, 116, 139);
            doc.setFontSize(8);
            const dateStr = a.date.split('-').reverse().join('/');
            doc.text(dateStr, groupX, chartY + chartHeight + 4.8, { align: "center" });
 
            // Valores acima das barras
            doc.setTextColor(71, 85, 105);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8.5);
            doc.text(`${lean}kg`, groupX - (barWidth / 2) - 0.5, chartY + chartHeight - leanHeight - 1.5, { align: "center" });
            doc.text(`${fat}kg`, groupX + (barWidth / 2) + 0.5, chartY + chartHeight - fatHeight - 1.5, { align: "center" });
        });
 
        currentY = chartY + chartHeight + 11;
    } else {
        currentY += 3;
    }
    
    // Caixa de Rodapé: Feedback Profissional e Relatório (Sempre posicionado no final)
    if (assessment.personalNotes90Days || comparativeFeedback) {
        const parts = [];
        if (assessment.personalNotes90Days) parts.push(assessment.personalNotes90Days);
        if (comparativeFeedback) parts.push(comparativeFeedback);
        const feedbackText = parts.join("\n\n");
        
        // Define exact remaining height to end elegantly before page bottom
        const remainingSpace = pageHeight - 14 - currentY;
        const boxHeight = Math.max(34, remainingSpace * 0.48); // Decreased height by half as requested
        
        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.roundedRect(14, currentY, pageWidth - 28, boxHeight, 2, 2, 'F');
        
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11.5);
        doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]); // Esmeralda
        doc.text("FEEDBACK PROFISSIONAL", 20, currentY + 7.5);
        
        // Render text with increased font size and line spacing for beautiful legibility
        renderMarkdownText(
            doc, 
            feedbackText, 
            20, 
            currentY + 14, 
            pageWidth - 40, 
            9.5, 
            4.8, 
            [255, 255, 255], 
            [241, 245, 249]
        );
    }
    
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text("Avaliação gerada por PT Manager Pro", pageWidth/2, pageHeight - 8, { align: "center" });

    doc.save(`Avaliacao_${student.name.replace(/\s+/g, '_')}_${assessment.date}.pdf`);
};
