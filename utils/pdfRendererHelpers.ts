import { jsPDF } from "jspdf";

export const renderMarkdownText = (
    doc: jsPDF, 
    text: string, 
    startX: number, 
    startY: number, 
    maxWidth: number, 
    normalFontSize = 11, 
    lineHeight = 6,
    headerColor: [number, number, number] = [15, 23, 42],
    normalColor: [number, number, number] = [51, 65, 85]
) => {
    let currentY = startY;
    
    // Clean up Markdown asterisks and hashes that might be leftover from AI
    let cleanText = text.replace(/\*\*/g, '').replace(/\*/g, '').replace(/#/g, '');
    
    const paragraphs = cleanText.split('\n');

    for (let p of paragraphs) {
        let textToPrint = p.trim();
        if (!textToPrint) {
            currentY += lineHeight / 2;
            continue;
        }

        // Check if line should be bold (ends with :, or is uppercase)
        const isHeader = textToPrint.endsWith(':') || textToPrint === textToPrint.toUpperCase();
        
        if (isHeader) {
            doc.setFont("helvetica", "bold");
            doc.setTextColor(headerColor[0], headerColor[1], headerColor[2]);
        } else {
            doc.setFont("helvetica", "normal");
            doc.setTextColor(normalColor[0], normalColor[1], normalColor[2]);
        }

        doc.setFontSize(normalFontSize);
        
        const lines = doc.splitTextToSize(textToPrint, maxWidth);
        doc.text(lines, startX, currentY);
        currentY += lines.length * lineHeight;
    }
    
    return currentY;
};
