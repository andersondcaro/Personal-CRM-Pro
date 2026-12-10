import { compressImage } from "../utils/imageUtils";
import React, { useState, useMemo } from 'react';
import { Plus, Download, ChevronLeft, ChevronRight, CheckCircle, Upload, X, Sparkles, Loader2, Edit2, Eye, FileText, Camera, Activity, User } from 'lucide-react';
import { Student, PhysicalAssessment, PersonalTrainer } from '../types';
import { generateAssessmentPDF } from '../utils/pdfAssessmentGenerator';
import { analyzePosturalImages } from '../utils/aiPosturalAnalysis';
import { analyzePhysicalSheetImage } from '../utils/aiPhysicalAnalysis';
import { generatePersonalNotes } from "../utils/aiGoalsGenerator";

interface AssessmentsViewProps {
  students: Student[];
  assessments: PhysicalAssessment[];
  trainer: PersonalTrainer;
  onAddAssessment: (assessment: PhysicalAssessment) => void;
  onUpdateAssessment: (assessment: PhysicalAssessment) => void;
  onDeleteAssessment: (id: string) => void;
}

const AssessmentsView: React.FC<AssessmentsViewProps> = ({ students, assessments, trainer, onAddAssessment, onUpdateAssessment, onDeleteAssessment }) => {
  const [selectedStudent, setSelectedStudent] = useState<string>('');
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingAssessment, setViewingAssessment] = useState<PhysicalAssessment | null>(null);
  const [step, setStep] = useState(1);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isAnalyzingPostural, setIsAnalyzingPostural] = useState(false);
  const [isGeneratingNotes, setIsGeneratingNotes] = useState(false);
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  const [formData, setFormData] = useState<Partial<PhysicalAssessment>>({
    protocol: 'Jackson_Pollock_7',
    date: new Date().toISOString().split('T')[0],
  });

  // Custom non-blocking Toast and Delete Confirm State
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [assessmentToDelete, setAssessmentToDelete] = useState<string | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(prev => prev?.message === message ? null : prev);
    }, 4500);
  };

  const handleAIAnalysisAll = async () => {
    if (!(trainer.geminiApiKey || "").trim()) {
        showToast("Por favor, configure sua chave da API no seu Perfil.", "error");
        return;
    }
    setIsAnalyzing(true);
    try {
        let newAnalysisData: any = {};
        let newPosturalGoals = "";
        let newPersonalNotes = "";
        
        if (sheetFile) {
            let base64String = "";
            try {
                base64String = await compressImage(sheetFile, 1200, 1200, 0.8);
            } catch(e) {
                console.error("Image compression error:", e);
                // Fallback
                base64String = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result as string);
                    reader.onerror = reject;
                    reader.readAsDataURL(sheetFile);
                });
            }
            const extractedAssessments = await analyzePhysicalSheetImage(trainer, base64String);
            
            if (Array.isArray(extractedAssessments) && extractedAssessments.length > 0) {
                // Sort by date desc
                extractedAssessments.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
                
                // The most recent is used for the current form
                newAnalysisData = extractedAssessments[0];
                
                // If there are older ones, save them directly to history
                if (extractedAssessments.length > 1) {
                    const olderAssessments = extractedAssessments.slice(1);
                    for (const old of olderAssessments) {
                        const newHistoricalAssessment: PhysicalAssessment = {
                            id: crypto.randomUUID(),
                            studentId: selectedStudent,
                            createdAt: new Date().toISOString(),
                            protocol: 'Jackson_Pollock_7', // Default or extracted
                            ...old
                        };
                        onAddAssessment(newHistoricalAssessment);
                    }
                    showToast(`${olderAssessments.length} avaliações históricas foram importadas com sucesso!`, "success");
                }
            } else {
                newAnalysisData = extractedAssessments;
            }
        }
        
        if (formData.frontPhotoUrl || formData.backPhotoUrl || formData.rightSidePhotoUrl || formData.leftSidePhotoUrl) {
            newPosturalGoals = await analyzePosturalImages(trainer, {
                front: formData.frontPhotoUrl,
                back: formData.backPhotoUrl,
                right: formData.rightSidePhotoUrl,
                left: formData.leftSidePhotoUrl
            });
        }
        
        const mergedData = { ...formData, ...newAnalysisData };
        if (mergedData.age || mergedData.mainGoal || mergedData.weight) {
            newPersonalNotes = await generatePersonalNotes(trainer, mergedData, previousAssessment, currentStudentName);
        }

        setFormData(prev => ({
            ...prev,
            ...newAnalysisData,
            ...(newPosturalGoals ? { posturalGoals: newPosturalGoals } : {}),
            ...(newPersonalNotes ? { personalNotes90Days: newPersonalNotes } : {})
        }));
        
        showToast("Análise concluída com sucesso! Revise os dados atuais no próximo passo.", "success");
        setStep(3);
    } catch (error: any) {
        console.error("Erro na análise IA:", error);
        showToast(error.message || "Erro na análise IA.", "error");
    } finally {
        setIsAnalyzing(false);
    }
  };

  // Derived list of assessments for the selected student
  const studentAssessments = useMemo(() => {
    if (!selectedStudent) return [];
    return assessments.filter(a => a.studentId === selectedStudent).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [assessments, selectedStudent]);

  const previousAssessment = useMemo(() => {
    const targetStudentId = formData.studentId || selectedStudent;
    if (!targetStudentId) return undefined;
    const history = assessments
      .filter(a => a.studentId === targetStudentId && a.id !== editingId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return history[0];
  }, [assessments, formData.studentId, selectedStudent, editingId]);

  const currentStudentName = useMemo(() => {
    const targetStudentId = formData.studentId || selectedStudent;
    return students.find(s => s.id === targetStudentId)?.name || 'Aluno';
  }, [students, formData.studentId, selectedStudent]);

  const handleInputChange = (field: keyof PhysicalAssessment, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleImageUpload = async (field: keyof PhysicalAssessment, file: File) => {
    try {
        const compressedBase64 = await compressImage(file, 800, 800, 0.7);
        handleInputChange(field, compressedBase64);
    } catch (e) {
        console.error("Erro ao comprimir imagem:", e);
        showToast("Erro ao processar imagem.", "error");
    }
  };

  const calculateResults = () => {
    const age = Number(formData.age) || 30;
    const weight = Number(formData.weight) || 0;
    const sum7 = (Number(formData.triceps) || 0) + 
                 (Number(formData.subscapular) || 0) + 
                 (Number(formData.midaxillary) || 0) + 
                 (Number(formData.suprailiac) || 0) + 
                 (Number(formData.abdominalSkinfold) || 0) + 
                 (Number(formData.thighSkinfold) || 0) + 
                 (Number(formData.calfSkinfold) || 0);

    const sum7Actual = sum7;
    const dc = 1.112 - (0.00043499 * sum7Actual) + (0.00000055 * Math.pow(sum7Actual, 2)) - (0.00028826 * age);
    
    // Siri Formula: %G = (4.95 / Dc - 4.50) * 100
    let fatPct = (4.95 / dc - 4.50) * 100;
    if (isNaN(fatPct) || fatPct < 0) fatPct = 0;
    
    const fatMass = weight * (fatPct / 100);
    const leanMass = weight - fatMass;
    const heightM = (Number(formData.height) || 0) / 100;
    const bmi = heightM > 0 ? weight / (heightM * heightM) : 0;

    return {
      bodyFatPercentage: Number(fatPct.toFixed(2)),
      fatMass: Number(fatMass.toFixed(2)),
      leanMass: Number(leanMass.toFixed(2)),
      bmi: Number(bmi.toFixed(2))
    };
  };

  const handleSave = () => {
    const results = calculateResults();
    const newAssessment: PhysicalAssessment = {
      ...formData,
      ...results,
      id: editingId || crypto.randomUUID(),
      studentId: selectedStudent,
      createdAt: formData.createdAt || new Date().toISOString()
    } as PhysicalAssessment;

    if (editingId) {
      onUpdateAssessment(newAssessment);
    } else {
      onAddAssessment(newAssessment);
    }
    
    setIsCreating(false);
    setEditingId(null);
    setStep(1);
    setSheetFile(null);
    setFormData({ protocol: 'Jackson_Pollock_7', date: new Date().toISOString().split('T')[0] }); setSheetFile(null);
  };

  const [isGeneratingPdf, setIsGeneratingPdf] = useState<string | null>(null);

  const handleDownloadPDF = async (assessment: PhysicalAssessment) => {
    const student = students.find(s => s.id === assessment.studentId);
    if (!student) return;
    
    setIsGeneratingPdf(assessment.id);
    try {
        // Sort descending so the most recent is at 0
        const sortedAssessmentsDesc = assessments
            .filter(a => a.studentId === student.id)
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            
        const currentIndex = sortedAssessmentsDesc.findIndex(a => a.id === assessment.id);
        const assessmentHistory = sortedAssessmentsDesc.slice(currentIndex);

        await generateAssessmentPDF(assessmentHistory, student, trainer);
    } catch (e) {
        console.error("Erro ao gerar PDF:", e);
        showToast("Erro ao gerar PDF.", "error");
    } finally {
        setIsGeneratingPdf(null);
    }
  };

  if (isCreating) {
    const results = calculateResults();
    return (
      <div className="p-4 max-w-4xl mx-auto">
        <header className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <button onClick={() => { setIsCreating(false); setEditingId(null); setFormData({ protocol: 'Jackson_Pollock_7', date: new Date().toISOString().split('T')[0] }); setSheetFile(null); }} className="p-2 bg-gray-100 rounded-lg text-gray-600 hover:bg-gray-200">
              <ChevronLeft size={20} />
            </button>
            <h2 className="text-xl font-bold text-gray-800">{editingId ? 'Editar Avaliação Física' : 'Nova Avaliação Física'}</h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-gray-500">Passo {step} de 3</span>
          </div>
        </header>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          {step === 1 && (
            <div className="space-y-4 animate-fade-in">
              <h3 className="font-bold text-lg text-gray-700 border-b border-gray-100 pb-2">1. Anamnese & Dados Gerais</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Data da Avaliação</label>
                  <input type="date" className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl" value={formData.date || ''} onChange={e => handleInputChange('date', e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Idade</label>
                  <input type="number" className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl" value={formData.age || ''} onChange={e => handleInputChange('age', Number(e.target.value))} />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Objetivo Principal</label>
                  <input type="text" className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl" value={formData.mainGoal || ''} onChange={e => handleInputChange('mainGoal', e.target.value)} placeholder="Ex: Hipertrofia, Emagrecimento, Qualidade de vida..." />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Lesões, Dores ou Restrições</label>
                  <textarea className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl h-24" value={formData.injuries || ''} onChange={e => handleInputChange('injuries', e.target.value)} placeholder="Descreva qualquer condição médica..." />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6 animate-fade-in">
              <h3 className="font-bold text-lg text-gray-700 border-b border-gray-100 pb-2">2. Uploads de Fotos & Análise IA</h3>
              <p className="text-sm text-gray-500 mb-4">Adicione a foto da ficha antropométrica e as fotos posturais. A IA irá processar os dados automaticamente.</p>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Ficha Antropométrica (Opcional)</label>
                      <div className="relative h-40 bg-gray-50 border-2 border-dashed border-gray-200 rounded-xl overflow-hidden flex flex-col items-center justify-center hover:bg-gray-100 transition-colors group">
                          {sheetFile ? (
                              <div className="text-center p-4">
                                  <CheckCircle size={32} className="text-emerald-500 mx-auto mb-2" />
                                  <span className="text-sm font-bold text-gray-700">Ficha selecionada</span>
                                  <button onClick={() => setSheetFile(null)} className="mt-2 text-xs text-red-500 font-bold hover:underline">Remover</button>
                              </div>
                          ) : (
                              <label className="flex flex-col items-center justify-center w-full h-full cursor-pointer text-gray-400 hover:text-blue-500">
                                  <Upload size={24} className="mb-2" />
                                  <span className="text-xs font-bold">Upload Ficha Física</span>
                                  <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files && setSheetFile(e.target.files[0])} />
                              </label>
                          )}
                      </div>
                  </div>
                  
                  <div className="space-y-2">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Fotos Posturais (Opcional)</label>
                      <div className="grid grid-cols-3 gap-2 h-40">
                          {[
                              { id: 'frontPhotoUrl', label: 'Frente' },
                              { id: 'backPhotoUrl', label: 'Costas' },
                              { id: 'rightSidePhotoUrl', label: 'Lateral' }
                          ].map(photo => (
                              <div key={photo.id} className="relative bg-gray-50 border border-gray-200 rounded-lg overflow-hidden flex flex-col items-center justify-center hover:bg-gray-100 transition-colors group">
                                  {formData[photo.id as keyof PhysicalAssessment] ? (
                                      <>
                                          <img src={formData[photo.id as keyof PhysicalAssessment] as string} alt={photo.label} className="w-full h-full object-cover" />
                                          <button onClick={() => handleInputChange(photo.id as keyof PhysicalAssessment, undefined)} className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
                                              <X size={12} />
                                          </button>
                                      </>
                                  ) : (
                                      <label className="flex flex-col items-center justify-center w-full h-full cursor-pointer text-gray-400 hover:text-blue-500 p-2">
                                          <Upload size={16} className="mb-1" />
                                          <span className="text-[10px] font-bold text-center leading-tight">{photo.label}</span>
                                          <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files && handleImageUpload(photo.id as keyof PhysicalAssessment, e.target.files[0])} />
                                      </label>
                                  )}
                              </div>
                          ))}
                      </div>
                  </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 pt-4 border-t border-gray-100">
                  <button 
                      onClick={handleAIAnalysisAll}
                      disabled={isAnalyzing}
                      className="flex-1 flex justify-center items-center gap-2 bg-indigo-600 text-white p-3 rounded-xl font-bold hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                  >
                      {isAnalyzing ? (
                          <><Loader2 size={20} className="animate-spin" /> Processando com IA...</>
                      ) : (
                          <><Sparkles size={20} /> Analisar com IA e Avançar</>
                      )}
                  </button>
                  <button 
                      onClick={() => setStep(3)}
                      className="flex-1 flex justify-center items-center gap-2 bg-gray-100 text-gray-700 p-3 rounded-xl font-bold hover:bg-gray-200 transition-colors"
                  >
                      Pular Análise IA (Preencher Manualmente)
                  </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6 animate-fade-in">
              <h3 className="font-bold text-lg text-gray-700 border-b border-gray-100 pb-2">3. Revisão da Avaliação</h3>
              
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Antropometria */}
                <div className="space-y-4">
                    <h4 className="font-bold text-gray-600 text-sm">Medidas Gerais e Perimetria</h4>
                    <div className="grid grid-cols-2 gap-3">
                        {/* Peso e Altura */}
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Peso (kg)</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.weight || ''} onChange={e => handleInputChange('weight', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Altura (cm)</label>
                            <input type="number" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.height || ''} onChange={e => handleInputChange('height', Number(e.target.value))} />
                        </div>
                        {/* Perimetria */}
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Tórax</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.chest || ''} onChange={e => handleInputChange('chest', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Cintura</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.waist || ''} onChange={e => handleInputChange('waist', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Abdômen</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.abdomen || ''} onChange={e => handleInputChange('abdomen', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Quadril</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.hips || ''} onChange={e => handleInputChange('hips', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Braço Dir. (Rel)</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.rightArmRelaxed || ''} onChange={e => handleInputChange('rightArmRelaxed', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Braço Esq. (Rel)</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.leftArmRelaxed || ''} onChange={e => handleInputChange('leftArmRelaxed', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Coxa Dir.</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.rightThigh || ''} onChange={e => handleInputChange('rightThigh', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Coxa Esq.</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.leftThigh || ''} onChange={e => handleInputChange('leftThigh', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Panturrilha Dir.</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.rightCalf || ''} onChange={e => handleInputChange('rightCalf', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Panturrilha Esq.</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.leftCalf || ''} onChange={e => handleInputChange('leftCalf', Number(e.target.value))} />
                        </div>
                    </div>
                </div>

                <div className="space-y-4">
                    <div className="flex justify-between items-center">
                        <h4 className="font-bold text-gray-600 text-sm">Dobras Cutâneas (mm)</h4>
                        <select className="p-1.5 text-xs bg-blue-50 border border-blue-200 text-blue-700 rounded font-bold" value={formData.protocol} onChange={e => handleInputChange('protocol', e.target.value)}>
                            <option value="Jackson_Pollock_7">J&P 7 Dobras</option>
                            <option value="Jackson_Pollock_3">J&P 3 Dobras</option>
                            <option value="Guedes">Guedes</option>
                        </select>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Tríceps</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.triceps || ''} onChange={e => handleInputChange('triceps', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Subescapular</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.subscapular || ''} onChange={e => handleInputChange('subscapular', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Axilar Média</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.midaxillary || ''} onChange={e => handleInputChange('midaxillary', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Suprailíaca</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.suprailiac || ''} onChange={e => handleInputChange('suprailiac', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Abdominal</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.abdominalSkinfold || ''} onChange={e => handleInputChange('abdominalSkinfold', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Coxa</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.thighSkinfold || ''} onChange={e => handleInputChange('thighSkinfold', Number(e.target.value))} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Panturrilha</label>
                            <input type="number" step="0.1" className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" value={formData.calfSkinfold || ''} onChange={e => handleInputChange('calfSkinfold', Number(e.target.value))} />
                        </div>
                    </div>
                </div>
              </div>

              {/* Goals and Postural Info */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-4 border-t border-gray-100">
                <div>
                  <div className="flex justify-between items-center mb-1">
                      <label className="block text-xs font-bold text-gray-500 uppercase">Objetivos Posturais e Condutas Biomecânicas</label>
                      <button 
                        onClick={async () => {
                          if (!(trainer.geminiApiKey || "").trim()) {
                            showToast("Configure sua chave de API no Perfil.", "error");
                            return;
                          }
                          if (!formData.frontPhotoUrl && !formData.backPhotoUrl && !formData.rightSidePhotoUrl && !formData.leftSidePhotoUrl) {
                            showToast("Adicione as fotos do posturograma no Passo 1 para a IA analisar.", "error");
                            return;
                          }
                          setIsAnalyzingPostural(true);
                          try {
                            const goals = await analyzePosturalImages(trainer, {
                                front: formData.frontPhotoUrl,
                                back: formData.backPhotoUrl,
                                right: formData.rightSidePhotoUrl,
                                left: formData.leftSidePhotoUrl
                            });
                            handleInputChange('posturalGoals', goals);
                            showToast("Análise postural gerada com base na sua personalidade de IA!", "success");
                          } catch (e: any) {
                            showToast(e.message || "Erro ao analisar postura.", "error");
                          } finally {
                            setIsAnalyzingPostural(false);
                          }
                        }}
                        disabled={isAnalyzingPostural}
                        className={`text-[10px] flex items-center gap-1 bg-indigo-100 text-indigo-700 px-2 py-1 rounded-md font-bold hover:bg-indigo-200 transition-colors ${isAnalyzingPostural ? 'opacity-60 cursor-not-allowed' : ''}`}
                        title="Analisar imagens do posturograma usando a Personalidade da IA"
                      >
                          {isAnalyzingPostural ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                          {isAnalyzingPostural ? "Analisando..." : "Analisar Imagens"}
                      </button>
                  </div>
                  <textarea className="w-full p-3 bg-indigo-50 border border-indigo-200 rounded-xl h-32" value={formData.posturalGoals || ''} onChange={e => handleInputChange('posturalGoals', e.target.value)} placeholder="Ex: Correção de hipercifose..." />
                </div>
                <div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1.5">
                      <div>
                        <label className="block text-xs font-bold text-emerald-950 uppercase">
                          Relatório de Avaliação Física & Postural e Metas (IA do Profissional)
                        </label>
                        <span className="text-[10px] text-emerald-700 font-medium block">
                          Cruzamento de achados atuais, comparativo anterior e metas de curto (30-45d) e médio prazo (90d) em até 15 linhas.
                        </span>
                      </div>
                      <button 
                        onClick={async () => {
                          if (!(trainer.geminiApiKey || "").trim()) {
                            showToast("Configure sua chave de API no Perfil.", "error");
                            return;
                          }
                          setIsGeneratingNotes(true);
                          try {
                            const notes = await generatePersonalNotes(trainer, formData, previousAssessment, currentStudentName);
                            handleInputChange('personalNotes90Days', notes);
                            showToast("Relatório e metas gerados com a IA do seu perfil!", "success");
                          } catch (e: any) {
                            showToast(e.message || "Erro ao gerar relatório com IA.", "error");
                          } finally {
                            setIsGeneratingNotes(false);
                          }
                        }}
                        disabled={isGeneratingNotes}
                        className={`text-xs flex items-center gap-1.5 bg-emerald-600 text-white px-3 py-1.5 rounded-lg font-bold hover:bg-emerald-700 transition-all shadow-xs ${isGeneratingNotes ? 'opacity-60 cursor-not-allowed' : ''}`}
                        title="Gerar Relatório de Avaliação com a IA do Profissional (Máx 15 Linhas)"
                      >
                          {isGeneratingNotes ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                          {isGeneratingNotes ? "Gerando Relatório..." : "Gerar Relatório com IA do Perfil"}
                      </button>
                  </div>
                  <textarea 
                    className="w-full p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl h-44 text-xs font-mono leading-relaxed focus:ring-emerald-500 focus:border-emerald-500" 
                    value={formData.personalNotes90Days || ''} 
                    onChange={e => handleInputChange('personalNotes90Days', e.target.value)} 
                    placeholder="Clique no botão acima para a IA do seu perfil gerar o relatório completo (máx 15 linhas) com avaliação atual, histórico anterior e metas de curto e médio prazo..." 
                  />
                </div>
              </div>
            </div>
          )}

          <div className="mt-8 flex justify-between items-center pt-4 border-t border-gray-100">
            <button
              onClick={() => setStep(Math.max(1, step - 1))}
              disabled={step === 1}
              className={`px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 ${step === 1 ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
            >
              <ChevronLeft size={20} /> Voltar
            </button>
            
            {step < 3 ? (
              <button
                onClick={() => setStep(step + 1)}
                className="px-6 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 flex items-center gap-2"
              >
                Próximo <ChevronRight size={20} />
              </button>
            ) : (
              <button
                onClick={handleSave}
                className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 flex items-center gap-2"
              >
                <CheckCircle size={20} /> Salvar Avaliação
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Avaliações Físicas</h1>
          <p className="text-sm text-gray-500 mt-1">Acompanhe a evolução física, postural e gamificação dos alunos.</p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <select 
            className="w-full sm:w-auto p-3 bg-gray-50 border border-gray-200 rounded-xl font-bold text-gray-700 outline-none focus:ring-2 focus:ring-emerald-500"
            value={selectedStudent}
            onChange={(e) => setSelectedStudent(e.target.value)}
          >
            <option value="">Selecione um aluno...</option>
            {students.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {selectedStudent && (
            <button 
              onClick={() => setIsCreating(true)}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 text-white px-5 py-3 rounded-xl font-bold hover:bg-blue-700 transition-colors"
            >
              <Plus size={20} /> Nova Avaliação
            </button>
          )}
        </div>
      </header>

      {selectedStudent ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[600px] whitespace-nowrap">
              <thead className="bg-gray-50 text-gray-500 text-xs uppercase font-bold border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4">Data</th>
                  <th className="px-6 py-4">Peso</th>
                  <th className="px-6 py-4">% Gordura</th>
                  <th className="px-6 py-4">Massa Magra</th>
                  <th className="px-6 py-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody>
                {studentAssessments.length > 0 ? (
                  studentAssessments.map(assessment => (
                    <tr key={assessment.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4 font-bold text-gray-700">
                        {new Date(assessment.date).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="px-6 py-4 text-gray-600">{assessment.weight} kg</td>
                      <td className="px-6 py-4 text-gray-600">
                         <span className="bg-orange-50 text-orange-700 px-2 py-1 rounded font-bold border border-orange-100">{assessment.bodyFatPercentage}%</span>
                      </td>
                      <td className="px-6 py-4 text-gray-600">{assessment.leanMass} kg</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-center gap-2">
                          <button 
                            onClick={() => setViewingAssessment(assessment)}
                            className="flex items-center gap-1 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg font-bold text-xs transition-colors shadow-2xs"
                            title="Visualização da Avaliação"
                          >
                            <Eye size={14} /> Visualização
                          </button>
                          <button 
                            onClick={() => {
                              setFormData(assessment);
                              setEditingId(assessment.id);
                              setStep(3);
                              setSheetFile(null);
                              setIsCreating(true);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg font-bold text-xs transition-colors shadow-2xs"
                            title="Editar"
                          >
                            <Edit2 size={14} /> Editar
                          </button>
                          <button 
                            onClick={() => handleDownloadPDF(assessment)}
                            disabled={isGeneratingPdf === assessment.id}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold text-xs transition-colors shadow-2xs ${isGeneratingPdf === assessment.id ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-blue-50 text-blue-700 hover:bg-blue-100'}`}
                            title="Baixar PDF"
                          >
                            {isGeneratingPdf === assessment.id ? (
                                <><Loader2 size={14} className="animate-spin" /> Gerando...</>
                            ) : (
                                <><Download size={14} /> Baixar PDF</>
                            )}
                          </button>
                          <button 
                            onClick={() => {
                              setAssessmentToDelete(assessment.id);
                            }}
                            className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            title="Excluir"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                      Nenhuma avaliação encontrada para este aluno.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-12 text-center">
          <div className="w-16 h-16 bg-blue-50 text-blue-500 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle size={32} />
          </div>
          <h3 className="text-lg font-bold text-gray-700 mb-2">Selecione um Aluno</h3>
          <p className="text-gray-500">Para visualizar ou criar uma nova avaliação física, selecione um aluno no menu acima.</p>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {assessmentToDelete && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm transition-opacity">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100 transform scale-100 transition-all">
            <h3 className="text-lg font-bold text-gray-800 mb-2">Excluir Avaliação?</h3>
            <p className="text-sm text-gray-500 mb-6">Tem certeza que deseja excluir esta avaliação física? Esta ação é permanente e não poderá ser desfeita.</p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setAssessmentToDelete(null)}
                className="px-4 py-2 bg-gray-100 text-gray-700 font-bold rounded-xl text-xs hover:bg-gray-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (assessmentToDelete) {
                    onDeleteAssessment(assessmentToDelete);
                    setAssessmentToDelete(null);
                    showToast("Avaliação excluída com sucesso!", "success");
                  }
                }}
                className="px-4 py-2 bg-red-600 text-white font-bold rounded-xl text-xs hover:bg-red-700 transition-colors"
              >
                Excluir Permanente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assessment Result View Modal */}
      {viewingAssessment && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm transition-opacity overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-gray-100 overflow-hidden animate-fade-in my-auto">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-800 to-teal-900 text-white flex items-center justify-between gap-3 sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/10 rounded-xl">
                  <Activity size={22} className="text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold">
                    Resultado da Avaliação Física
                  </h3>
                  <p className="text-xs text-emerald-200">
                    {students.find(s => s.id === viewingAssessment.studentId)?.name || 'Aluno'} • {new Date(viewingAssessment.date).toLocaleDateString('pt-BR')}
                  </p>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDownloadPDF(viewingAssessment)}
                  disabled={isGeneratingPdf === viewingAssessment.id}
                  className="px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all"
                  title="Baixar PDF"
                >
                  {isGeneratingPdf === viewingAssessment.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  <span className="hidden sm:inline">Baixar PDF</span>
                </button>
                <button
                  onClick={() => {
                    const current = viewingAssessment;
                    setViewingAssessment(null);
                    setFormData(current);
                    setEditingId(current.id);
                    setStep(3);
                    setSheetFile(null);
                    setIsCreating(true);
                  }}
                  className="px-3 py-1.5 bg-amber-400 hover:bg-amber-500 text-gray-900 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all"
                  title="Editar"
                >
                  <Edit2 size={14} />
                  <span className="hidden sm:inline">Editar</span>
                </button>
                <button
                  onClick={() => setViewingAssessment(null)}
                  className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-6 text-gray-700 text-xs">
              {/* KPIs Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-emerald-50/80 rounded-xl border border-emerald-100">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase block">Peso Total</span>
                  <span className="text-lg font-bold text-emerald-950">{viewingAssessment.weight} kg</span>
                </div>
                <div className="p-3 bg-orange-50/80 rounded-xl border border-orange-100">
                  <span className="text-[10px] font-bold text-orange-800 uppercase block">% Gordura</span>
                  <span className="text-lg font-bold text-orange-950">{viewingAssessment.bodyFatPercentage}%</span>
                </div>
                <div className="p-3 bg-blue-50/80 rounded-xl border border-blue-100">
                  <span className="text-[10px] font-bold text-blue-800 uppercase block">Massa Magra</span>
                  <span className="text-lg font-bold text-blue-950">{viewingAssessment.leanMass} kg</span>
                </div>
                <div className="p-3 bg-red-50/80 rounded-xl border border-red-100">
                  <span className="text-[10px] font-bold text-red-800 uppercase block">Massa Gorda</span>
                  <span className="text-lg font-bold text-red-950">{viewingAssessment.fatMass} kg</span>
                </div>
              </div>

              {/* General & Protocol Data */}
              <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">Altura</span>
                  <span className="font-bold text-gray-800">{viewingAssessment.height} cm</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">IMC</span>
                  <span className="font-bold text-gray-800">{viewingAssessment.bmi}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">Idade</span>
                  <span className="font-bold text-gray-800">{viewingAssessment.age || '-'} anos</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">Protocolo</span>
                  <span className="font-bold text-gray-800">{viewingAssessment.protocol || 'J&P 7 Dobras'}</span>
                </div>
                {viewingAssessment.mainGoal && (
                  <div className="col-span-2 sm:col-span-4 border-t border-gray-200/60 pt-2 mt-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase block">Objetivo Principal</span>
                    <span className="font-medium text-gray-800">{viewingAssessment.mainGoal}</span>
                  </div>
                )}
              </div>

              {/* Perimetry */}
              <div>
                <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Activity size={14} className="text-emerald-600" />
                  Circunferências / Perimetria (cm)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white p-3 rounded-xl border border-gray-100">
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Tórax:</span><strong className="text-gray-900">{viewingAssessment.chest || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Cintura:</span><strong className="text-gray-900">{viewingAssessment.waist || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Abdômen:</span><strong className="text-gray-900">{viewingAssessment.abdomen || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Quadril:</span><strong className="text-gray-900">{viewingAssessment.hips || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Braço Dir. (Rel):</span><strong className="text-gray-900">{viewingAssessment.rightArmRelaxed || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Braço Esq. (Rel):</span><strong className="text-gray-900">{viewingAssessment.leftArmRelaxed || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Coxa Dir.:</span><strong className="text-gray-900">{viewingAssessment.rightThigh || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Coxa Esq.:</span><strong className="text-gray-900">{viewingAssessment.leftThigh || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Panturrilha Dir.:</span><strong className="text-gray-900">{viewingAssessment.rightCalf || '-'} cm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Panturrilha Esq.:</span><strong className="text-gray-900">{viewingAssessment.leftCalf || '-'} cm</strong></div>
                </div>
              </div>

              {/* Skinfolds */}
              <div>
                <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FileText size={14} className="text-blue-600" />
                  Dobras Cutâneas (mm)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white p-3 rounded-xl border border-gray-100">
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Tricipital:</span><strong className="text-gray-900">{viewingAssessment.triceps || '-'} mm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Subescapular:</span><strong className="text-gray-900">{viewingAssessment.subscapular || '-'} mm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Axilar Média:</span><strong className="text-gray-900">{viewingAssessment.midaxillary || '-'} mm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Suprailíaca:</span><strong className="text-gray-900">{viewingAssessment.suprailiac || '-'} mm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Abdominal:</span><strong className="text-gray-900">{viewingAssessment.abdominalSkinfold || '-'} mm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Coxa:</span><strong className="text-gray-900">{viewingAssessment.thighSkinfold || '-'} mm</strong></div>
                  <div className="p-2 bg-gray-50/50 rounded-lg"><span className="text-gray-500 block">Panturrilha:</span><strong className="text-gray-900">{viewingAssessment.calfSkinfold || '-'} mm</strong></div>
                </div>
              </div>

              {/* Postural Photos & Sheet */}
              {(viewingAssessment.frontPhotoUrl || viewingAssessment.backPhotoUrl || viewingAssessment.rightSidePhotoUrl || viewingAssessment.leftSidePhotoUrl || viewingAssessment.sheetPhotoUrl) && (
                <div>
                  <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Camera size={14} className="text-purple-600" />
                    Fotos & Ficha
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {viewingAssessment.frontPhotoUrl && (
                      <div className="border border-gray-200 rounded-xl overflow-hidden bg-gray-50">
                        <span className="text-[10px] font-bold text-gray-500 block px-2 py-1 text-center bg-gray-100">Anterior</span>
                        <img src={viewingAssessment.frontPhotoUrl} alt="Anterior" className="w-full h-32 object-cover" />
                      </div>
                    )}
                    {viewingAssessment.backPhotoUrl && (
                      <div className="border border-gray-200 rounded-xl overflow-hidden bg-gray-50">
                        <span className="text-[10px] font-bold text-gray-500 block px-2 py-1 text-center bg-gray-100">Posterior</span>
                        <img src={viewingAssessment.backPhotoUrl} alt="Posterior" className="w-full h-32 object-cover" />
                      </div>
                    )}
                    {viewingAssessment.rightSidePhotoUrl && (
                      <div className="border border-gray-200 rounded-xl overflow-hidden bg-gray-50">
                        <span className="text-[10px] font-bold text-gray-500 block px-2 py-1 text-center bg-gray-100">Lateral Dir.</span>
                        <img src={viewingAssessment.rightSidePhotoUrl} alt="Perfil Direita" className="w-full h-32 object-cover" />
                      </div>
                    )}
                    {viewingAssessment.leftSidePhotoUrl && (
                      <div className="border border-gray-200 rounded-xl overflow-hidden bg-gray-50">
                        <span className="text-[10px] font-bold text-gray-500 block px-2 py-1 text-center bg-gray-100">Lateral Esq.</span>
                        <img src={viewingAssessment.leftSidePhotoUrl} alt="Perfil Esquerda" className="w-full h-32 object-cover" />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Notes & AI Feedback */}
              {viewingAssessment.posturalGoals && (
                <div className="bg-purple-50/50 border border-purple-100 p-3.5 rounded-xl space-y-1">
                  <span className="font-bold text-purple-900 text-xs flex items-center gap-1">
                    <Sparkles size={14} className="text-purple-600" /> Metas Posturais & Recomendações
                  </span>
                  <p className="text-purple-950 whitespace-pre-wrap leading-relaxed">{viewingAssessment.posturalGoals}</p>
                </div>
              )}

              {viewingAssessment.personalNotes90Days && (
                <div className="bg-emerald-50/50 border border-emerald-100 p-3.5 rounded-xl space-y-1">
                  <span className="font-bold text-emerald-900 text-xs flex items-center gap-1">
                    <Sparkles size={14} className="text-emerald-600" /> Observações & Metas de 90 Dias do Personal
                  </span>
                  <p className="text-emerald-950 whitespace-pre-wrap leading-relaxed">{viewingAssessment.personalNotes90Days}</p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
              <button
                onClick={() => setViewingAssessment(null)}
                className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold rounded-xl text-xs transition-colors"
              >
                Fechar
              </button>
              
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const current = viewingAssessment;
                    setViewingAssessment(null);
                    setFormData(current);
                    setEditingId(current.id);
                    setStep(3);
                    setSheetFile(null);
                    setIsCreating(true);
                  }}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs transition-colors flex items-center gap-1.5"
                >
                  <Edit2 size={14} /> Editar
                </button>
                <button
                  onClick={() => handleDownloadPDF(viewingAssessment)}
                  disabled={isGeneratingPdf === viewingAssessment.id}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition-colors flex items-center gap-1.5"
                >
                  <Download size={14} /> Baixar PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[999] max-w-sm">
          <div className={`p-4 rounded-xl shadow-lg border text-xs font-bold flex items-center gap-2 ${
            toast.type === 'success' 
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
              : toast.type === 'error' 
                ? 'bg-red-50 text-red-800 border-red-200' 
                : 'bg-blue-50 text-blue-800 border-blue-200'
          }`}>
            <span className="flex-1">{toast.message}</span>
            <button onClick={() => setToast(null)} className="p-1 hover:bg-black/5 rounded">
              <X size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AssessmentsView;
