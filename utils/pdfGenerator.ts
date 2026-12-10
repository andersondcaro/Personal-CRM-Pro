import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Student, PersonalTrainer, BillingModel } from '../types';
import { getMonthName, formatCurrency, getTrainingDatesInMonth } from './dateUtils';
import { getDefaultFixedQuota, getStudentFixedMonthlyValue } from './vacationBank';
import { getStudentSessionValueForMonth } from './pricing';

export interface PDFData {
    student: Student;
    trainer: PersonalTrainer;
    targetMonth: number;
    targetYear: number;
    projectedClasses: number;
    discountSessions: string;
    balanceSessionsUsed: number;
    applyFjCredit: boolean;
    previousMonthFjDates: string[];
    manuallyAbatedDates: string[];
    observation: string;
    finalSessionsToPay: number;
    finalTotal: number;
    historyData: { month: string; freq: string; pct: string }[];
    billingModel?: BillingModel;
    fixedMonthlyClasses?: number;
    fixedMonthlyValue?: number;
    unitSessionValue?: number;
    isVacationMonth?: boolean;
    vacationBankSessionsUsed?: number;
    vacationPeriodLabel?: string;
}

export const generateBillingPDF = async (data: PDFData) => {
    const {
        student,
        trainer,
        targetMonth,
        targetYear,
        projectedClasses,
        discountSessions,
        balanceSessionsUsed = 0,
        applyFjCredit,
        previousMonthFjDates = [],
        manuallyAbatedDates = [],
        observation = '',
        finalSessionsToPay,
        finalTotal,
        historyData = [],
        billingModel = student.billingModel || 'per_class',
        fixedMonthlyClasses: rawFixedMonthlyClasses,
        fixedMonthlyValue: rawFixedMonthlyValue,
        unitSessionValue: rawUnitSessionValue,
        isVacationMonth = false,
        vacationBankSessionsUsed = 0,
        vacationPeriodLabel = ''
    } = data;

    const isFixed = billingModel === 'fixed_monthly';
    const fixedMonthlyClasses = rawFixedMonthlyClasses && rawFixedMonthlyClasses > 0
        ? rawFixedMonthlyClasses
        : getDefaultFixedQuota({ ...student, billingModel });
    const monthSessionValue =
        rawUnitSessionValue !== undefined && rawUnitSessionValue > 0
            ? rawUnitSessionValue
            : getStudentSessionValueForMonth(student, targetMonth, targetYear);
    const fixedMonthlyValue = isFixed
        ? (rawFixedMonthlyValue && rawFixedMonthlyValue > 0
            ? rawFixedMonthlyValue
            : getStudentFixedMonthlyValue({ ...student, billingModel, fixedMonthlyClasses }, targetMonth, targetYear))
        : 0;
    const baseClasses = isFixed ? fixedMonthlyClasses : projectedClasses;
    const unitValue = isFixed
        ? (monthSessionValue > 0 ? monthSessionValue : (fixedMonthlyClasses > 0 && fixedMonthlyValue > 0 ? fixedMonthlyValue / fixedMonthlyClasses : 0))
        : monthSessionValue;
    const baseTotal = isFixed ? fixedMonthlyValue : baseClasses * monthSessionValue;

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const primaryColor: [number, number, number] = [16, 185, 129]; // Emerald 500
    const darkColor: [number, number, number] = [31, 41, 55]; // Gray 800

    // 1. Header
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]); 
    doc.rect(0, 0, pageWidth, 50, 'F');
    
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(26);
    doc.text("Relatório Mensal de Treino", 14, 25);
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(isFixed ? "Plano Fixo Mensal · Acompanhamento Financeiro" : "Acompanhamento Financeiro", 14, 32);

    let headerRightX = pageWidth - 14;

    // Add Logo if exists
    if (trainer.logo) {
        try {
            const img = new Image();
            img.src = trainer.logo;
            img.crossOrigin = "Anonymous"; 
            await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
            });
            
            const maxDim = 25;
            const ratio = Math.min(maxDim / img.width, maxDim / img.height);
            const w = img.width * ratio;
            const h = img.height * ratio;
            
            // Draw image
            doc.addImage(img, 'PNG', pageWidth - 14 - w, 12, w, h);
            
            // Shift text to left
            headerRightX -= (w + 5);
        } catch (e) {
            console.error("Error loading logo for PDF", e);
        }
    }

    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text(trainer.name || "PT Manager Pro", headerRightX, 25, { align: 'right' });
    if (trainer.cref) {
        doc.setFontSize(10);
        doc.text(`CREF: ${trainer.cref}`, headerRightX, 32, { align: 'right' });
    }

    // 2. Client Summary
    doc.setDrawColor(230, 230, 230);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 60, pageWidth - 28, 35, 3, 3, 'FD');

    doc.setTextColor(darkColor[0], darkColor[1], darkColor[2]);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text(student.name, 20, 72);
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 100, 100);
    doc.text(isFixed ? `Aluno(a) · Plano Fixo (${fixedMonthlyClasses} aulas/mês)` : "Aluno(a)", 20, 78);

    doc.setFontSize(14);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.setFont("helvetica", "bold");
    doc.text(`${getMonthName(targetMonth)} ${targetYear}`, pageWidth - 20, 72, { align: 'right' });
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.setFont("helvetica", "normal");
    doc.text("Período de Referência", pageWidth - 20, 78, { align: 'right' });

    // 3. Billing Table
    const billingRows: any[][] = [
        [
            isFixed ? 'Plano Mensal Fixo' : 'Aulas Previstas',
            `${baseClasses} ${baseClasses === 1 ? 'sessão' : 'sessões'}`,
            formatCurrency(unitValue),
            formatCurrency(baseTotal)
        ]
    ];

    if (isFixed && isVacationMonth && vacationBankSessionsUsed > 0) {
        billingRows.push([
            `Caixa de Férias (${vacationPeriodLabel || 'Recesso programado'})`,
            `${vacationBankSessionsUsed} ${vacationBankSessionsUsed === 1 ? 'aula compensada' : 'aulas compensadas'}`,
            'Banco anual',
            'Incluso no plano'
        ]);
    }

    // Detailed Abatement Rows
    if (manuallyAbatedDates.length > 0) {
        const formattedDates = manuallyAbatedDates.map(dateStr => {
            const dateObj = new Date(dateStr);
            return dateObj.getDate().toString().padStart(2, '0');
        }).join(', ');

        billingRows.push([
            `Abatimento: ${manuallyAbatedDates.length} ${manuallyAbatedDates.length === 1 ? 'sessão' : 'sessões'} (Dias: ${formattedDates})`,
            `-${manuallyAbatedDates.length} ${manuallyAbatedDates.length === 1 ? 'sessão' : 'sessões'}`,
            formatCurrency(unitValue),
            `-${formatCurrency(manuallyAbatedDates.length * unitValue)}`
        ]);
    }

    const totalDeducted = (parseInt(discountSessions) || 0) + (applyFjCredit ? previousMonthFjDates.length : 0) + balanceSessionsUsed;
    
    if (manuallyAbatedDates.length < totalDeducted) {
        billingRows.push([
            'Outros Abatimentos (Não vinculados a datas)',
            `-${totalDeducted - manuallyAbatedDates.length} sessões`,
            formatCurrency(unitValue),
            `-${formatCurrency((totalDeducted - manuallyAbatedDates.length) * unitValue)}`
        ]);
    }

    // Add Projected Days to PDF
    const allDates = getTrainingDatesInMonth(targetYear, targetMonth, student.trainingDays);
    
    let currentY = 100;
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text("Dias de Treino:", 14, currentY);
    
    let currentX = 40;
    const startX = 40;
    const maxWidth = pageWidth - 14;

    allDates.forEach((date, index) => {
        const dateStr = date.toISOString();
        const dayStr = date.getDate().toString().padStart(2, '0');
        const isAbated = manuallyAbatedDates.includes(dateStr);
        const isLast = index === allDates.length - 1;
        const text = dayStr + (isLast ? '' : ', ');
        
        const textWidth = doc.getTextWidth(text);

        if (currentX + textWidth > maxWidth) {
            currentX = startX;
            currentY += 5;
        }

        if (isAbated) {
            doc.setTextColor(220, 38, 38); // Red
            doc.setDrawColor(220, 38, 38);
            doc.text(text, currentX, currentY);
            // Strikethrough
            doc.setLineWidth(0.5);
            const strikeY = currentY - 1.2; // Adjusted for better centering
            doc.line(currentX, strikeY, currentX + doc.getTextWidth(dayStr), strikeY); 
        } else {
            doc.setTextColor(darkColor[0], darkColor[1], darkColor[2]);
            doc.text(text, currentX, currentY);
        }

        currentX += textWidth;
    });
    
    // Adjust Y for table
    currentY += 10;

    autoTable(doc, {
        startY: currentY,
        head: [['Descrição', 'Quantidade', 'Valor Unitário', 'Total']],
        body: billingRows,
        theme: 'plain',
        headStyles: { 
            fillColor: [248, 250, 252], 
            textColor: [100, 100, 100], 
            fontStyle: 'bold',
            halign: 'left'
        },
        bodyStyles: {
            textColor: darkColor,
            fontSize: 11,
            cellPadding: 6
        },
        columnStyles: {
            0: { fontStyle: 'bold' },
            3: { halign: 'right', fontStyle: 'bold', textColor: primaryColor }
        },
        foot: [[
            'TOTAL A PAGAR', 
            '', 
            '', 
            formatCurrency(finalTotal)
        ]],
        footStyles: {
            fillColor: primaryColor,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            halign: 'right',
            fontSize: 12
        }
    });

    // 4. Attendance History
    let finalY = (doc as any).lastAutoTable.finalY + 15;
    
    // Add Observation if exists
    if (observation.trim()) {
        doc.setFillColor(248, 250, 252); // Light Gray/Blue
        doc.setDrawColor(226, 232, 240); // Border color
        doc.roundedRect(14, finalY, pageWidth - 28, 25, 2, 2, 'FD');
        
        doc.setTextColor(darkColor[0], darkColor[1], darkColor[2]);
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.text("Observações:", 18, finalY + 8);
        
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(100, 100, 100);
        
        const splitObs = doc.splitTextToSize(observation, pageWidth - 36);
        doc.text(splitObs, 18, finalY + 14);
        
        // Adjust finalY based on observation height
        finalY += 25 + (splitObs.length > 2 ? (splitObs.length - 2) * 5 : 0) + 10;
    } else {
        finalY += 10;
    }
    
    doc.setTextColor(darkColor[0], darkColor[1], darkColor[2]);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("Histórico de Frequência (Últimos 3 Meses)", 14, finalY);

    const historyRows = historyData.map(h => [h.month, h.freq, h.pct]);

    if (historyRows.length > 0) {
        autoTable(doc, {
            startY: finalY + 10,
            head: [['Mês', 'Frequência', 'Aproveitamento']],
            body: historyRows,
            theme: 'grid',
            headStyles: { fillColor: darkColor },
            columnStyles: {
                2: { halign: 'center', fontStyle: 'bold' }
            }
        });
        finalY = (doc as any).lastAutoTable.finalY + 15;
    } else {
        doc.setFontSize(10);
        doc.setTextColor(150, 150, 150);
        doc.setFont("helvetica", "normal");
        doc.text("Nenhum registro de aula encontrado no período.", 14, finalY + 10);
        finalY += 25;
    }

    const remainingBalance = student.balance - balanceSessionsUsed;
    if (finalY > doc.internal.pageSize.height - 70) {
        doc.addPage();
        finalY = 20;
    }

    if (finalY > doc.internal.pageSize.height - 30) {
        doc.addPage();
        finalY = 20;
    }

    doc.setFillColor(239, 246, 255); // blue-50
    doc.setDrawColor(191, 219, 254); // blue-200
    doc.roundedRect(14, finalY, pageWidth - 28, 20, 1, 1, 'FD');
    doc.setDrawColor(96, 165, 250); // blue-400 for left border
    doc.setLineWidth(1.5);
    doc.line(14, finalY, 14, finalY + 20); // left accent border

    doc.setTextColor(30, 64, 175); // blue-800
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("Saldo de Aulas Acumuladas", 18, finalY + 7);
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(29, 78, 216); // blue-700
    
    if (remainingBalance > 0) {
        doc.text(`Neste ciclo, restam ${remainingBalance} ${remainingBalance === 1 ? 'aula' : 'aulas'} em haver (oriundas de meses anteriores).`, 18, finalY + 12);
        doc.text(`Esse saldo ficará disponível para reposições ou abatimentos futuros.`, 18, finalY + 16);
    } else {
        doc.text(`Neste ciclo, não há aulas acumuladas em haver.`, 18, finalY + 12);
        doc.text(`O saldo atual de reposições é zero.`, 18, finalY + 16);
    }

    // Footer
    const pageCount = (doc as any).internal.getNumberOfPages();
    for(let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(200);
        doc.text(`${trainer.name} - Relatório Gerado Automaticamente`, 14, doc.internal.pageSize.height - 10);
        if (trainer.phone) {
            doc.text(trainer.phone, pageWidth - 14, doc.internal.pageSize.height - 10, { align: 'right' });
        }
    }

    doc.save(`Relatorio_${student.name}.pdf`);
};
