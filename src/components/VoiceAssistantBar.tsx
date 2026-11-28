import { useEffect, useRef, useState } from 'react';
import { Check, Ear, EarOff, Mic, MicOff, Volume2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  classifyVoiceCommand,
  extractWakeWordCommand,
  isSpeechRecognitionSupported,
  loadVoiceSettings,
  speakText,
  type VoiceCommandClassification,
} from '../lib/voiceAssistant';
import type { InventoryItem } from '../types/domain';
import type { AppTab } from './MainHeader';

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceAssistantBarProps {
  userEmail: string | null;
  isAdmin: boolean;
  inventory: InventoryItem[];
  onNavigate: (tab: AppTab, isConsumoMode: boolean, searchTerm?: string) => void;
  onTriggerEntryFromVoice: (text: string) => void;
  onConfirmConsume: (item: InventoryItem, quantity: number) => Promise<void>;
}

export function VoiceAssistantBar({
  userEmail,
  isAdmin,
  inventory,
  onNavigate,
  onTriggerEntryFromVoice,
  onConfirmConsume,
}: VoiceAssistantBarProps) {
  const [speechSupported] = useState(() => isSpeechRecognitionSupported());
  const [isHandsFree, setIsHandsFree] = useState(false);
  const [isListeningOnce, setIsListeningOnce] = useState(false);
  const [lastTranscript, setLastTranscript] = useState('');
  const [pendingAction, setPendingAction] = useState<VoiceCommandClassification | null>(null);
  const [isConfirmingConsume, setIsConfirmingConsume] = useState(false);

  const handsFreeRef = useRef(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;

  const settings = loadVoiceSettings(userEmail);

  const handleCommand = (commandText: string) => {
    if (!commandText.trim()) return;
    setLastTranscript(commandText);
    const result = classifyVoiceCommand(commandText, inventoryRef.current);

    if (settings.speakResponses && result.spokenReply) {
      speakText(result.spokenReply);
    }

    if (result.intent === 'navigate') {
      if (result.isConsumoMode && !isAdmin) {
        toast.info('Aba Consumo é exclusiva de administradores.');
        return;
      }
      onNavigate(result.tab, result.isConsumoMode, result.searchTerm);
      setPendingAction(null);
      return;
    }

    if (result.intent === 'entry') {
      onTriggerEntryFromVoice(result.rawText);
      setPendingAction(null);
      return;
    }

    if (result.intent === 'consume') {
      if (!isAdmin) {
        toast.info('Apenas administradores podem dar baixa no estoque.');
        return;
      }
      setPendingAction(result);
      return;
    }

    // query
    setPendingAction(result);
  };

  useEffect(() => {
    return () => {
      handsFreeRef.current = false;
      recognitionRef.current?.stop();
    };
  }, []);

  const createRecognition = (continuous: boolean): BrowserSpeechRecognition | null => {
    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return null;
    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.continuous = continuous;
    rec.interimResults = false;
    return rec;
  };

  const toggleHandsFree = () => {
    if (!speechSupported) {
      toast.error('Reconhecimento de voz contínuo disponível no Chrome e Edge.');
      return;
    }

    if (isHandsFree) {
      handsFreeRef.current = false;
      setIsHandsFree(false);
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      return;
    }

    const rec = createRecognition(true);
    if (!rec) return;

    handsFreeRef.current = true;
    setIsHandsFree(true);
    setIsListeningOnce(false);
    recognitionRef.current = rec;

    rec.onresult = (event) => {
      const lastIdx = event.results.length - 1;
      const chunk = event.results[lastIdx]?.[0]?.transcript || '';
      const currentSettings = loadVoiceSettings(userEmail);
      const wake = extractWakeWordCommand(chunk, currentSettings.assistantName);
      if (wake.matched && wake.command) {
        handleCommand(wake.command);
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        handsFreeRef.current = false;
        setIsHandsFree(false);
        toast.error('Permissão de microfone negada.');
      }
    };

    rec.onend = () => {
      if (handsFreeRef.current) {
        try {
          rec.start();
        } catch {
          handsFreeRef.current = false;
          setIsHandsFree(false);
        }
      }
    };

    try {
      rec.start();
      toast.success(`Modo Mãos Livres ativo! Diga "${settings.assistantName}..."`);
    } catch {
      handsFreeRef.current = false;
      setIsHandsFree(false);
    }
  };

  const startSingleVoiceCommand = () => {
    if (!speechSupported) {
      toast.info('Use o microfone na aba Entrada neste navegador.');
      onNavigate('entrada', false);
      return;
    }

    if (isListeningOnce) {
      recognitionRef.current?.stop();
      setIsListeningOnce(false);
      return;
    }

    if (isHandsFree) {
      handsFreeRef.current = false;
      setIsHandsFree(false);
      recognitionRef.current?.stop();
    }

    const rec = createRecognition(false);
    if (!rec) return;
    recognitionRef.current = rec;
    setIsListeningOnce(true);

    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      const currentSettings = loadVoiceSettings(userEmail);
      const wake = extractWakeWordCommand(transcript, currentSettings.assistantName);
      handleCommand(wake.matched && wake.command ? wake.command : transcript);
    };

    rec.onerror = () => {
      setIsListeningOnce(false);
    };

    rec.onend = () => {
      setIsListeningOnce(false);
    };

    try {
      rec.start();
    } catch {
      setIsListeningOnce(false);
    }
  };

  return (
    <>
      {pendingAction && (
        <div className="fixed bottom-36 right-4 left-4 z-50 mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl md:bottom-24 md:left-auto md:right-6 md:w-96 dark:border-border dark:bg-card">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-primary">
              <Volume2 className="h-4 w-4" />
              <span>{settings.assistantName}</span>
            </div>
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {lastTranscript && (
            <p className="mt-1 text-xs italic text-slate-400 dark:text-muted-foreground">
              "{lastTranscript}"
            </p>
          )}

          <p className="mt-2 text-sm font-bold text-slate-800 dark:text-foreground">
            {pendingAction.spokenReply}
          </p>

          {pendingAction.intent === 'consume' && pendingAction.matchedItem && (
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                disabled={isConfirmingConsume}
                onClick={async () => {
                  const target = pendingAction.matchedItem;
                  if (!target) return;
                  setIsConfirmingConsume(true);
                  try {
                    await onConfirmConsume(target, pendingAction.quantity);
                    setPendingAction(null);
                  } finally {
                    setIsConfirmingConsume(false);
                  }
                }}
                className="flex-1 rounded-xl bg-rose-600 font-black text-white hover:bg-rose-700"
              >
                <Check className="mr-1.5 h-4 w-4" />
                Confirmar baixa (-{pendingAction.quantity} {pendingAction.matchedItem.nome})
              </Button>
            </div>
          )}

          {pendingAction.intent === 'query' && pendingAction.matches.length > 0 && (
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onNavigate('inventário', false, pendingAction.query);
                  setPendingAction(null);
                }}
                className="h-9 rounded-xl text-xs font-black"
              >
                Ver no estoque
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="fixed bottom-20 right-4 z-40 flex items-center gap-2 md:bottom-6 md:right-6">
        {speechSupported && (
          <button
            type="button"
            onClick={toggleHandsFree}
            title={
              isHandsFree
                ? `Mãos livres ativo (diga "${settings.assistantName}...")`
                : `Ativar escuta contínua ("${settings.assistantName}...")`
            }
            className={`flex h-12 items-center gap-2 rounded-full border px-4 text-xs font-black shadow-lg transition-all ${
              isHandsFree
                ? 'border-emerald-500 bg-emerald-600 text-white animate-pulse'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-accent'
            }`}
          >
            {isHandsFree ? <Ear className="h-4 w-4" /> : <EarOff className="h-4 w-4" />}
            <span className="hidden sm:inline">{isHandsFree ? `Ouvindo (${settings.assistantName})` : 'Mãos Livres'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={startSingleVoiceCommand}
          title="Falar comando de voz"
          aria-label="Falar comando de voz"
          className={`flex h-14 w-14 items-center justify-center rounded-full shadow-xl transition-transform active:scale-95 ${
            isListeningOnce
              ? 'bg-rose-600 text-white animate-pulse'
              : 'bg-primary text-primary-foreground hover:opacity-95'
          }`}
        >
          {isListeningOnce ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
        </button>
      </div>
    </>
  );
}
