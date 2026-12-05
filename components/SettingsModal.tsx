
import React, { useEffect, useRef, useState } from 'react';
import { X, Settings, Download, Upload, Database, FileJson, FileSpreadsheet, RefreshCw, ArrowRight, CheckCircle, ArrowLeft, Eye, Trash2, AlertTriangle, Sparkles, Image as ImageIcon, Square } from 'lucide-react';
import * as dataService from '../services/dataService';
import {
  CookbookEnrichStatus,
  getCookbookEnrichStatus,
  getMpishiAiStatus,
  MpishiAiStatus,
  saveMpishiAiConfig,
  startCookbookEnrich,
  stopCookbookEnrich,
} from '../services/geminiService';
import { Recipe, WeeklyPlan } from '../types';
import { getInventoryLocations } from '../services/storageService';

interface SettingsModalProps {
  onClose: () => void;
  recipes: Recipe[];
  inventory: string[];
  weeklyPlan: WeeklyPlan;
  onImportData: (type: 'RECIPES' | 'INVENTORY' | 'BACKUP', data: any) => void;
  onReset?: () => void; // New prop for clearing data
  onAiStatusUpdated?: (status: MpishiAiStatus) => void;
  onCookbookEnriched?: () => void;
}

type ViewState = 'MENU' | 'CSV_WIZARD';
type WizardStep = 'UPLOAD' | 'MAP' | 'PREVIEW' | 'CONFIRM';

const SettingsModal: React.FC<SettingsModalProps> = ({ onClose, recipes, inventory, weeklyPlan, onImportData, onReset, onAiStatusUpdated, onCookbookEnriched }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [view, setView] = useState<ViewState>('MENU');

  // Local Avery / Ollama AI Config State
  const [aiStatus, setAiStatus] = useState<MpishiAiStatus | null>(null);
  const [ollamaUrl, setOllamaUrl] = useState('http://127.0.0.1:11434');
  const [textModel, setTextModel] = useState('qwen2.5:7b');
  const [visionModel, setVisionModel] = useState('gemma3:4b');
  const [commandCenterUrl, setCommandCenterUrl] = useState('http://100.110.217.40:8765');
  const [autoSyncPlan, setAutoSyncPlan] = useState(true);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  // Cookbook Auto-Tag & Photo Enrichment State
  const [enrichAutoTag, setEnrichAutoTag] = useState(true);
  const [enrichFindPhotos, setEnrichFindPhotos] = useState(true);
  const [enrichStatus, setEnrichStatus] = useState<CookbookEnrichStatus | null>(null);
  const [enrichStarting, setEnrichStarting] = useState(false);

  useEffect(() => {
    getMpishiAiStatus().then(status => {
      if (!status) return;
      setAiStatus(status);
      if (status.ollamaUrl) setOllamaUrl(status.ollamaUrl);
      if (status.ollamaModel) setTextModel(status.ollamaModel);
      if (status.ollamaVisionModel) setVisionModel(status.ollamaVisionModel);
      if (status.commandCenterUrl !== undefined) setCommandCenterUrl(status.commandCenterUrl);
      if (status.autoSyncPlan !== undefined) setAutoSyncPlan(status.autoSyncPlan);
    });
    getCookbookEnrichStatus().then(st => {
      if (st) setEnrichStatus(st);
    });
  }, []);

  useEffect(() => {
    if (!enrichStatus?.running) return;
    const timer = setInterval(async () => {
      const st = await getCookbookEnrichStatus();
      if (st) {
        setEnrichStatus(st);
        if (!st.running) {
          onCookbookEnriched?.();
        }
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [enrichStatus?.running, onCookbookEnriched]);

  const handleStartEnrich = async () => {
    setEnrichStarting(true);
    try {
      const res = await startCookbookEnrich({
        autoTag: enrichAutoTag,
        findPhotos: enrichFindPhotos,
        overwritePhotos: false,
      });
      if (res?.job) setEnrichStatus(res.job);
    } catch (err) {
      console.error(err);
    } finally {
      setEnrichStarting(false);
    }
  };

  const handleStopEnrich = async () => {
    await stopCookbookEnrich();
    const st = await getCookbookEnrichStatus();
    if (st) setEnrichStatus(st);
  };

  const handleSaveAiConfig = async () => {
    setAiSaving(true);
    setAiMessage(null);
    try {
      const updated = await saveMpishiAiConfig({
        ollamaUrl: ollamaUrl.trim(),
        ollamaModel: textModel.trim(),
        ollamaVisionModel: visionModel.trim(),
        commandCenterUrl: commandCenterUrl.trim(),
        autoSyncPlan,
      });
      setAiStatus(updated);
      onAiStatusUpdated?.(updated);
      setAiMessage(
        updated.online
          ? `Connected to ${updated.provider === 'avery-ollama' ? 'Local Avery / Ollama' : 'Cloud Gemini'} (${updated.ollamaModel})`
          : `Saved, but Ollama at ${updated.ollamaUrl} is currently unreachable.`
      );
    } catch (err: any) {
      setAiMessage(`Error: ${err.message || 'Could not save AI settings'}`);
    } finally {
      setAiSaving(false);
    }
  };
  
  // Wizard State
  const [wizardStep, setWizardStep] = useState<WizardStep>('UPLOAD');
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [previewRecipes, setPreviewRecipes] = useState<Recipe[]>([]);
  
  // Danger Zone State
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Mapping State (CSV Header Index)
  const [mapping, setMapping] = useState<Record<string, number>>({
      title: -1,
      ingredients: -1,
      instructions: -1,
      prepTime: -1,
      cookTime: -1,
      servings: -1,
      tags: -1,
      imageUrl: -1,
      sourceUrl: -1
  });

  const handleExportJSON = () => {
    const locs = getInventoryLocations();
    dataService.exportBackup(recipes, inventory, weeklyPlan, locs);
  };

  const handleExportRecipesCSV = () => dataService.exportRecipesToCSV(recipes);
  const handleExportInventoryCSV = () => dataService.exportInventoryToCSV(inventory);

  const handleQuickImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setImportStatus("Parsing...");
      const result = await dataService.parseImportFile(file);
      onImportData(result.type, result.data);
      setImportStatus(`Success! Loaded ${result.type.toLowerCase()}.`);
      setTimeout(() => setImportStatus(null), 3000);
    } catch (err: any) {
      console.error(err);
      setImportStatus(`Error: ${err.message}`);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const startWizard = () => {
      setView('CSV_WIZARD');
      setWizardStep('UPLOAD');
      setCsvFile(null);
      setMapping({
        title: -1,
        ingredients: -1,
        instructions: -1,
        prepTime: -1,
        cookTime: -1,
        servings: -1,
        tags: -1,
        imageUrl: -1,
        sourceUrl: -1
      });
  };

  const handleWizardFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
          const { headers, rows } = await dataService.readRawCsv(file);
          if (headers.length === 0) throw new Error("Empty CSV");
          
          setCsvHeaders(headers);
          setCsvRows(rows);
          setCsvFile(file);
          
          // Try Auto-Map
          const newMapping = { ...mapping };
          headers.forEach((h, idx) => {
              const lower = h.toLowerCase();
              if (lower.includes('title') || lower.includes('name')) newMapping.title = idx;
              if (lower.includes('ingredient')) newMapping.ingredients = idx;
              if (lower.includes('instruction') || lower.includes('direction') || lower.includes('method')) newMapping.instructions = idx;
              if (lower.includes('prep')) newMapping.prepTime = idx;
              if (lower.includes('cook')) newMapping.cookTime = idx;
              if (lower.includes('serving') || lower.includes('yield')) newMapping.servings = idx;
              if (lower.includes('tag') || lower.includes('category')) newMapping.tags = idx;
              if (lower.includes('image') || lower.includes('photo')) newMapping.imageUrl = idx;
              if (lower.includes('source') || lower.includes('url') || lower.includes('link')) newMapping.sourceUrl = idx;
          });
          setMapping(newMapping);
          setWizardStep('MAP');
      } catch (err) {
          alert("Failed to read CSV. Please check the file format.");
      }
  };

  const handleGeneratePreview = () => {
      const finalMapping: dataService.CsvMapping = {
          title: mapping.title,
          ingredients: mapping.ingredients,
          instructions: mapping.instructions,
          prepTime: mapping.prepTime,
          cookTime: mapping.cookTime,
          servings: mapping.servings,
          tags: mapping.tags,
          imageUrl: mapping.imageUrl,
          sourceUrl: mapping.sourceUrl
      };
      // Preview first 5 rows
      const sample = csvRows.slice(0, 5);
      const generated = dataService.convertMappedCsvToRecipes(csvHeaders, sample, finalMapping);
      setPreviewRecipes(generated);
      setWizardStep('PREVIEW');
  };

  const finishWizard = () => {
      const finalMapping: dataService.CsvMapping = {
          title: mapping.title,
          ingredients: mapping.ingredients,
          instructions: mapping.instructions,
          prepTime: mapping.prepTime,
          cookTime: mapping.cookTime,
          servings: mapping.servings,
          tags: mapping.tags,
          imageUrl: mapping.imageUrl,
          sourceUrl: mapping.sourceUrl
      };
      
      const recipes = dataService.convertMappedCsvToRecipes(csvHeaders, csvRows, finalMapping);
      onImportData('RECIPES', recipes);
      setView('MENU');
      setImportStatus(`Successfully imported ${recipes.length} recipes via Wizard!`);
  };

  const renderMenu = () => (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-2">
        {/* Local Avery / Ollama AI Engine */}
        <div className="p-4 bg-[#F6F2EA] border border-[#D8CFC0] rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-[#1C1915] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#C4622D]" />
                    Avery & Local Ollama AI
                </h4>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    aiStatus?.online
                        ? 'bg-[#1D3B2A]/10 text-[#1D3B2A] border-[#1D3B2A]/25'
                        : 'bg-[#C4622D]/10 text-[#A54E20] border-[#C4622D]/30'
                }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${aiStatus?.online ? 'bg-[#2D6A4F]' : 'bg-[#C4622D]'}`} />
                    {aiStatus?.online ? `Online • ${aiStatus.ollamaModel}` : 'Offline'}
                </span>
            </div>
            <p className="text-xs text-[#5C564E] leading-relaxed">
                Mpishi routes recipe imports, modifications, and pantry recommendations through your local Avery Ollama server (no Gemini API key required). For LXC deployment, use your Windows PC&apos;s Tailscale IP.
            </p>
            <div className="space-y-2.5">
                <div>
                    <label className="block text-[11px] font-medium text-[#5C564E] mb-1">Ollama / Avery server URL</label>
                    <input
                        type="text"
                        value={ollamaUrl}
                        onChange={(e) => setOllamaUrl(e.target.value)}
                        placeholder="http://127.0.0.1:11434 or http://100.x.y.z:11434"
                        className="w-full px-3 py-2 text-xs font-mono bg-[#FDFBF7] border border-[#D8CFC0] rounded-lg focus:outline-none focus:border-[#1D3B2A]"
                    />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                    <div>
                        <label className="block text-[11px] font-medium text-[#5C564E] mb-1">Text model (JSON)</label>
                        <input
                            type="text"
                            value={textModel}
                            onChange={(e) => setTextModel(e.target.value)}
                            placeholder="qwen2.5:7b"
                            className="w-full px-3 py-2 text-xs font-mono bg-[#FDFBF7] border border-[#D8CFC0] rounded-lg focus:outline-none focus:border-[#1D3B2A]"
                        />
                    </div>
                    <div>
                        <label className="block text-[11px] font-medium text-[#5C564E] mb-1">Vision model (Photos)</label>
                        <input
                            type="text"
                            value={visionModel}
                            onChange={(e) => setVisionModel(e.target.value)}
                            placeholder="gemma3:4b"
                            className="w-full px-3 py-2 text-xs font-mono bg-[#FDFBF7] border border-[#D8CFC0] rounded-lg focus:outline-none focus:border-[#1D3B2A]"
                        />
                    </div>
                </div>
                <div>
                    <label className="block text-[11px] font-medium text-[#5C564E] mb-1">Delbridge Family App URL (for Meal Plan &amp; Calendar sync)</label>
                    <input
                        type="text"
                        value={commandCenterUrl}
                        onChange={(e) => setCommandCenterUrl(e.target.value)}
                        placeholder="http://100.110.217.40:8765"
                        className="w-full px-3 py-2 text-xs font-mono bg-[#FDFBF7] border border-[#D8CFC0] rounded-lg focus:outline-none focus:border-[#1D3B2A]"
                    />
                    <label className="mt-1.5 flex items-center gap-2 text-[11px] text-[#5C564E] cursor-pointer">
                        <input
                            type="checkbox"
                            checked={autoSyncPlan}
                            onChange={(e) => setAutoSyncPlan(e.target.checked)}
                            className="accent-[#1D3B2A] rounded"
                        />
                        <span>Auto-push meal plan edits to Family App &amp; Google Calendar</span>
                    </label>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[#5C564E]">
                        {aiStatus?.availableModels?.length
                            ? `Models ready: ${aiStatus.availableModels.slice(0, 3).join(', ')}`
                            : '100% Nut-Free SunButter guard active'}
                    </span>
                    <button
                        type="button"
                        onClick={handleSaveAiConfig}
                        disabled={aiSaving}
                        className="px-3.5 py-1.5 bg-[#1D3B2A] hover:bg-[#2D6A4F] text-[#FDFBF7] rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                        {aiSaving ? 'Testing...' : 'Save & Test'}
                    </button>
                </div>
                {aiMessage && (
                    <div className={`text-xs p-2.5 rounded-lg border ${
                        aiMessage.startsWith('Connected')
                            ? 'bg-[#1D3B2A]/10 text-[#1D3B2A] border-[#1D3B2A]/25'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}>
                        {aiMessage}
                    </div>
                )}
            </div>
        </div>

        {/* Auto-Tag & Self-Hosted Food Photo Enrichment */}
        <div className="p-4 bg-[#FDFBF7] border border-[#D8CFC0] rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-[#1C1915] flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-[#1D3B2A]" />
                    Auto-Tag &amp; Find Recipe Photos
                </h4>
                <span className="text-[11px] font-medium text-[#5C564E] tabular-nums">
                    {recipes.length} recipes
                </span>
            </div>
            <p className="text-xs text-[#5C564E] leading-relaxed">
                Uses Avery to standardize tags (meal, cuisine, protein, style) and downloads real food photos directly into Mpishi&apos;s local storage for any placeholder images. Creates an automatic backup first.
            </p>
            <div className="space-y-1.5 text-xs text-[#1C1915]">
                <label className="flex items-center gap-2 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={enrichAutoTag}
                        onChange={(e) => setEnrichAutoTag(e.target.checked)}
                        disabled={enrichStatus?.running}
                        className="accent-[#1D3B2A] rounded"
                    />
                    <span>Auto-tag recipes with fewer than 3 tags (keeps existing tags)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={enrichFindPhotos}
                        onChange={(e) => setEnrichFindPhotos(e.target.checked)}
                        disabled={enrichStatus?.running}
                        className="accent-[#1D3B2A] rounded"
                    />
                    <span>Find &amp; save local photos for placeholder/missing images</span>
                </label>
            </div>

            {enrichStatus && (enrichStatus.running || enrichStatus.lastFinishedAt) && (
                <div className="p-3 bg-[#F6F2EA] border border-[#D8CFC0] rounded-lg space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-[#1C1915] tabular-nums">
                        <span className="truncate pr-2">
                            {enrichStatus.running ? `Processing: ${enrichStatus.currentTitle}` : `Finished: ${enrichStatus.currentTitle}`}
                        </span>
                        <span>{enrichStatus.processed} / {enrichStatus.total}</span>
                    </div>
                    <div className="w-full h-2 bg-[#EDE6D8] rounded-full overflow-hidden">
                        <div
                            className="h-full bg-[#1D3B2A] transition-all duration-300"
                            style={{ width: `${enrichStatus.total > 0 ? Math.round((enrichStatus.processed / enrichStatus.total) * 100) : 0}%` }}
                        />
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] text-[#5C564E] tabular-nums">
                        <span>Tagged: <strong className="text-[#1C1915]">{enrichStatus.taggedCount}</strong></span>
                        <span>Photos saved: <strong className="text-[#1C1915]">{enrichStatus.photoCount}</strong></span>
                        <span>Skipped: <strong className="text-[#1C1915]">{enrichStatus.skippedCount}</strong></span>
                    </div>
                </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
                {enrichStatus?.running ? (
                    <button
                        type="button"
                        onClick={handleStopEnrich}
                        className="px-3.5 py-1.5 bg-[#C4622D] hover:bg-[#A54E20] text-[#FDFBF7] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                        <Square className="w-3 h-3 fill-current" /> Stop
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={handleStartEnrich}
                        disabled={enrichStarting || (!enrichAutoTag && !enrichFindPhotos)}
                        className="px-3.5 py-1.5 bg-[#C4622D] hover:bg-[#A54E20] text-[#FDFBF7] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                        <Sparkles className="w-3.5 h-3.5" />
                        {enrichStarting ? 'Starting...' : 'Enrich All Recipes'}
                    </button>
                )}
            </div>
        </div>

        {/* Export Section */}
        <div>
            <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
            <Download className="w-4 h-4" /> Export Data
            </h4>
            <div className="grid gap-3">
            <button onClick={handleExportJSON} className="flex items-center justify-between p-3 bg-white border border-gray-200 hover:border-chef-300 rounded-lg group transition-all">
                <div className="flex items-center gap-3">
                <div className="bg-indigo-50 p-2 rounded-md text-indigo-600"><FileJson className="w-5 h-5" /></div>
                <div className="text-left">
                    <div className="font-bold text-gray-800">Full System Backup</div>
                    <div className="text-xs text-gray-500">JSON • Includes Everything</div>
                </div>
                </div>
                <Download className="w-4 h-4 text-gray-300 group-hover:text-chef-600" />
            </button>

            <button onClick={handleExportRecipesCSV} className="flex items-center justify-between p-3 bg-white border border-gray-200 hover:border-chef-300 rounded-lg group transition-all">
                <div className="flex items-center gap-3">
                <div className="bg-green-50 p-2 rounded-md text-green-600"><FileSpreadsheet className="w-5 h-5" /></div>
                <div className="text-left">
                    <div className="font-bold text-gray-800">Export Recipes</div>
                    <div className="text-xs text-gray-500">CSV • Excel Compatible</div>
                </div>
                </div>
                <Download className="w-4 h-4 text-gray-300 group-hover:text-chef-600" />
            </button>
            
            <button onClick={handleExportInventoryCSV} className="flex items-center justify-between p-3 bg-white border border-gray-200 hover:border-chef-300 rounded-lg group transition-all">
                <div className="flex items-center gap-3">
                <div className="bg-amber-50 p-2 rounded-md text-amber-600"><FileSpreadsheet className="w-5 h-5" /></div>
                <div className="text-left">
                    <div className="font-bold text-gray-800">Export Inventory</div>
                    <div className="text-xs text-gray-500">CSV • Excel Compatible</div>
                </div>
                </div>
                <Download className="w-4 h-4 text-gray-300 group-hover:text-chef-600" />
            </button>
            </div>
        </div>

        {/* Import Section */}
        <div className="border-t border-gray-100 pt-6">
            <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Upload className="w-4 h-4" /> Import Data
            </h4>
            
            <div className="grid gap-3">
                {/* Wizard Button */}
                <button onClick={startWizard} className="flex items-center justify-between p-4 bg-chef-50 border border-chef-200 hover:bg-chef-100 hover:border-chef-300 rounded-xl group transition-all shadow-sm">
                    <div className="flex items-center gap-3">
                        <div className="bg-white p-2 rounded-full text-chef-600 shadow-sm"><RefreshCw className="w-6 h-6" /></div>
                        <div className="text-left">
                            <div className="font-bold text-chef-800">Bulk CSV Import Wizard</div>
                            <div className="text-xs text-chef-600">Import any CSV recipe collection and map columns</div>
                        </div>
                    </div>
                    <ArrowRight className="w-5 h-5 text-chef-400 group-hover:text-chef-600" />
                </button>

                {/* Quick Upload */}
                <div className="relative flex items-center justify-between p-3 bg-white border border-dashed border-gray-300 hover:border-gray-400 rounded-lg group transition-all cursor-pointer">
                    <input 
                        ref={fileInputRef}
                        type="file" 
                        accept=".json,.csv" 
                        onChange={handleQuickImport}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    />
                    <div className="flex items-center gap-3">
                        <div className="bg-gray-100 p-2 rounded-md text-gray-500"><Database className="w-5 h-5" /></div>
                        <div className="text-left">
                            <div className="font-bold text-gray-700">Restore Backup / Quick Import</div>
                            <div className="text-xs text-gray-400">mpishi_backup.json or standardized csv</div>
                        </div>
                    </div>
                </div>
            </div>

            {importStatus && (
                <div className={`mt-4 text-sm font-bold p-3 rounded-lg border text-center ${importStatus.includes('Error') ? 'bg-red-50 text-red-600 border-red-100' : 'bg-green-50 text-green-600 border-green-100'}`}>
                    {importStatus}
                </div>
            )}
        </div>

        {/* Danger Zone */}
        {onReset && (
             <div className="border-t border-red-100 pt-6 mt-6">
                 <h4 className="text-sm font-bold text-red-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                     <AlertTriangle className="w-4 h-4" /> Danger Zone
                 </h4>
                 
                 {!showClearConfirm ? (
                     <button 
                       onClick={() => setShowClearConfirm(true)}
                       className="w-full p-3 bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 rounded-lg text-sm font-bold transition-colors flex items-center justify-center gap-2"
                     >
                        <Trash2 className="w-4 h-4" /> Clear All Local Data
                     </button>
                 ) : (
                     <div className="bg-red-50 border border-red-200 rounded-lg p-4 animate-in fade-in slide-in-from-top-1">
                         <p className="text-red-800 font-bold text-sm mb-2 text-center">Are you sure? This will delete all recipes.</p>
                         <div className="flex gap-2">
                             <button 
                               onClick={() => setShowClearConfirm(false)}
                               className="flex-1 py-2 bg-white text-gray-600 border border-gray-200 rounded-md text-sm font-medium hover:bg-gray-50"
                             >
                                Cancel
                             </button>
                             <button 
                               onClick={() => { onReset(); onClose(); }}
                               className="flex-1 py-2 bg-red-600 text-white rounded-md text-sm font-bold hover:bg-red-700 shadow-sm"
                             >
                                Yes, Clear Everything
                             </button>
                         </div>
                     </div>
                 )}
             </div>
        )}
    </div>
  );

  const renderWizard = () => (
      <div className="flex flex-col h-full animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center gap-2 mb-4">
              <button 
                onClick={() => {
                  if (wizardStep === 'PREVIEW') setWizardStep('MAP');
                  else if (wizardStep === 'MAP') setWizardStep('UPLOAD');
                  else setView('MENU');
                }} 
                className="text-gray-400 hover:text-gray-600"
              >
                  <ArrowLeft className="w-5 h-5" />
              </button>
              <h4 className="font-bold text-gray-800">
                  {wizardStep === 'UPLOAD' && 'Step 1: Upload CSV'}
                  {wizardStep === 'MAP' && 'Step 2: Map Columns'}
                  {wizardStep === 'PREVIEW' && 'Step 3: Preview Data'}
              </h4>
          </div>

          <div className="flex-1 overflow-y-auto">
              {wizardStep === 'UPLOAD' && (
                  <div className="h-64 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center bg-gray-50 hover:bg-gray-100 transition-colors relative">
                      <input 
                        type="file" 
                        accept=".csv"
                        onChange={handleWizardFileUpload}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <FileSpreadsheet className="w-12 h-12 text-gray-400 mb-3" />
                      <p className="font-bold text-gray-600">Click to Select CSV File</p>
                      <p className="text-xs text-gray-400">or drag and drop here</p>
                  </div>
              )}

              {wizardStep === 'MAP' && (
                  <div className="space-y-4">
                      <div className="bg-blue-50 p-3 rounded-lg text-sm text-blue-700 mb-4">
                          <p>We found <strong>{csvRows.length}</strong> rows. Please match your CSV columns to Mpishi's fields.</p>
                      </div>

                      {/* Required Fields */}
                      <div className="space-y-3">
                          <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Required Fields</h5>
                          {[
                              { key: 'title', label: 'Recipe Title' },
                              { key: 'ingredients', label: 'Ingredients List' },
                              { key: 'instructions', label: 'Instructions / Method' }
                          ].map(field => (
                              <div key={field.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white border border-gray-200 rounded-lg">
                                  <label className="font-bold text-gray-700 w-1/3 flex items-center gap-1">
                                      {field.label} <span className="text-red-500">*</span>
                                  </label>
                                  <select 
                                      className={`flex-1 p-2 rounded-lg border ${mapping[field.key] === -1 ? 'border-red-300 bg-red-50' : 'border-gray-300 bg-white'}`}
                                      value={mapping[field.key]}
                                      onChange={(e) => setMapping({...mapping, [field.key]: parseInt(e.target.value)})}
                                  >
                                      <option value={-1}>-- Select Column --</option>
                                      {csvHeaders.map((h, i) => (
                                          <option key={i} value={i}>{h}</option>
                                      ))}
                                  </select>
                              </div>
                          ))}
                      </div>

                      {/* Optional Fields */}
                      <div className="space-y-3 mt-6">
                          <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Optional Fields</h5>
                          {[
                              { key: 'prepTime', label: 'Prep Time (min)' },
                              { key: 'cookTime', label: 'Cook Time (min)' },
                              { key: 'servings', label: 'Servings / Yield' },
                              { key: 'imageUrl', label: 'Image URL' },
                              { key: 'sourceUrl', label: 'Source / Link' },
                              { key: 'tags', label: 'Tags / Categories' }
                          ].map(field => (
                              <div key={field.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-gray-50 border border-gray-100 rounded-lg">
                                  <label className="font-medium text-gray-600 w-1/3">
                                      {field.label}
                                  </label>
                                  <select 
                                      className="flex-1 p-2 rounded-lg border border-gray-200 bg-white text-sm"
                                      value={mapping[field.key]}
                                      onChange={(e) => setMapping({...mapping, [field.key]: parseInt(e.target.value)})}
                                  >
                                      <option value={-1}>-- Skip --</option>
                                      {csvHeaders.map((h, i) => (
                                          <option key={i} value={i}>{h}</option>
                                      ))}
                                  </select>
                              </div>
                          ))}
                      </div>
                  </div>
              )}

              {wizardStep === 'PREVIEW' && (
                  <div className="space-y-4">
                      <div className="bg-purple-50 p-3 rounded-lg text-sm text-purple-700 mb-4 flex items-center gap-2">
                         <Eye className="w-5 h-5 shrink-0" />
                         <p>Previewing <strong>{previewRecipes.length}</strong> of {csvRows.length} recipes. Check if data looks correct.</p>
                      </div>

                      <div className="space-y-4">
                          {previewRecipes.map((r, i) => (
                              <div key={i} className="border border-gray-200 rounded-lg p-3 bg-white text-sm">
                                  <div className="font-bold text-gray-800 text-lg mb-1">{r.title || <span className="text-red-400 italic">Missing Title</span>}</div>
                                  <div className="grid grid-cols-2 gap-2 text-gray-600 mb-2">
                                      <div><span className="font-bold">Time:</span> {r.prepTime + r.cookTime}m</div>
                                      <div><span className="font-bold">Servings:</span> {r.servings}</div>
                                  </div>
                                  <div className="mb-2">
                                      <span className="font-bold block text-xs uppercase text-gray-400">Ingredients ({r.ingredients.length})</span>
                                      <div className="text-gray-700 pl-2 border-l-2 border-gray-200 mt-1 text-xs">
                                          {r.ingredients.slice(0, 3).map((ing, idx) => (
                                              <div key={idx}>{ing.amount} {ing.unit} {ing.item}</div>
                                          ))}
                                          {r.ingredients.length > 3 && <div className="italic text-gray-400">...and {r.ingredients.length - 3} more</div>}
                                      </div>
                                  </div>
                                  <div>
                                      <span className="font-bold block text-xs uppercase text-gray-400">Steps ({r.instructions.length})</span>
                                      <div className="text-gray-700 mt-1 line-clamp-2 text-xs">
                                          {r.instructions[0]}
                                      </div>
                                  </div>
                              </div>
                          ))}
                      </div>
                  </div>
              )}
          </div>

          <div className="mt-4 pt-4 border-t border-gray-100 flex justify-end">
              {wizardStep === 'MAP' && (
                  <button 
                      onClick={handleGeneratePreview}
                      disabled={mapping.title === -1 || mapping.ingredients === -1 || mapping.instructions === -1}
                      className="px-6 py-2 bg-chef-600 text-white font-bold rounded-lg hover:bg-chef-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                      <Eye className="w-4 h-4" />
                      Generate Preview
                  </button>
              )}

              {wizardStep === 'PREVIEW' && (
                  <button 
                      onClick={finishWizard}
                      className="px-6 py-2 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 flex items-center gap-2 shadow-lg shadow-green-200"
                  >
                      <CheckCircle className="w-5 h-5" />
                      Confirm & Import {csvRows.length} Recipes
                  </button>
              )}
          </div>
      </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1915]/60 backdrop-blur-sm">
      <div className="bg-[#FDFBF7] border border-[#D8CFC0] rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] h-[680px]">
        <div className="p-4 border-b border-[#D8CFC0] flex justify-between items-center bg-[#F6F2EA]">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#1D3B2A]" />
            <h3 className="font-display font-semibold text-[#1C1915]">
                {view === 'MENU' ? 'Settings & Local Avery AI' : 'CSV Import Wizard'}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-[#EDE6D8] rounded-full transition-colors">
            <X className="w-5 h-5 text-[#5C564E]" />
          </button>
        </div>

        <div className="p-6 flex-1 overflow-y-auto">
             {view === 'MENU' ? renderMenu() : renderWizard()}
        </div>

        {view === 'MENU' && (
            <div className="p-4 bg-[#F6F2EA] border-t border-[#D8CFC0] flex justify-end gap-2">
            <button onClick={onClose} className="px-4 py-2 bg-[#EDE6D8] text-[#1C1915] hover:bg-[#D8CFC0] rounded-lg text-sm font-medium transition-colors">
                Close
            </button>
            </div>
        )}
      </div>
    </div>
  );
};

export default SettingsModal;
