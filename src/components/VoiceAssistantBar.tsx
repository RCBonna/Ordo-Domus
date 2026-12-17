import { useEffect, useRef, useState } from 'react';
import { Check, Ear, EarOff, Mic, MicOff, Send, Volume2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  classifyVoiceCommand,
  extractWakeWordCommand,
  formatSpokenReply,
  isSpeechRecognitionSupported,
  loadVoiceSettings,
  speakText,
  type VoiceCommandClassification,
} from '../lib/voiceAssistant';
import type { InventoryItem } from '../types/domain';
import type { AppTab } from './MainHeader';

const COMMAND_SILENCE_DELAY_MS = 2000;

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult extends ArrayLike<BrowserSpeechRecognitionAlternative> {
  isFinal?: boolean;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex?: number; results: ArrayLike<BrowserSpeechRecognitionResult> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceAssistantBarProps {
  userEmail: string | null;
  userName?: string | null;
  isAdmin: boolean;
  inventory: InventoryItem[];
  onNavigate: (tab: AppTab, isConsumoMode: boolean, searchTerm?: string) => void;
  onTriggerEntryFromVoice: (text: string) => void;
  onConfirmConsume: (item: InventoryItem, quantity: number) => Promise<void>;
}

export function VoiceAssistantBar({
  userEmail,
  userName,
  isAdmin,
  inventory,
  onNavigate,
  onTriggerEntryFromVoice,
  onConfirmConsume,
}: VoiceAssistantBarProps) {
  const [speechSupported] = useState(() => isSpeechRecognitionSupported());
  const [isHandsFree, setIsHandsFree] = useState(false);
  const [isListeningOnce, setIsListeningOnce] = useState(false);
  const [liveCaption, setLiveCaption] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [pendingAction, setPendingAction] = useState<VoiceCommandClassification | null>(null);
  const [isConfirmingConsume, setIsConfirmingConsume] = useState(false);

  const handsFreeRef = useRef(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;

  const bufferedCommandRef = useRef('');
  const sessionFinalBufferRef = useRef('');
  const silenceTimerRef = useRef<number | null>(null);
  const wakeActiveRef = useRef(false);
  const ignoreSpeechUntilRef = useRef(0);
  const lastDispatchedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  const settings = loadVoiceSettings(userEmail);

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

  const handleCommand = (commandText: string) => {
    const raw = commandText.trim();
    if (!raw || raw === '...') return;

    const currentSettings = loadVoiceSettings(userEmail);
    const wake = extractWakeWordCommand(raw, currentSettings.assistantName);
    const clean = (wake.matched ? wake.command : raw).trim();
    if (!clean) return;

    const now = Date.now();
    if (
      lastDispatchedRef.current.text === clean &&
      now - lastDispatchedRef.current.at < 4000
    ) {
      return;
    }
    lastDispatchedRef.current = { text: clean, at: now };

    setLastTranscript(clean);
    setLiveCaption('');
    bufferedCommandRef.current = '';
    sessionFinalBufferRef.current = '';
    wakeActiveRef.current = false;

    const result = classifyVoiceCommand(clean, inventoryRef.current);
    const personalizedReply = formatSpokenReply(userName, result.spokenReply);

    if (currentSettings.speakResponses && personalizedReply) {
      ignoreSpeechUntilRef.current = Date.now() + 2500;
      speakText(personalizedReply, currentSettings.voiceGender);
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

    setPendingAction(result);
  };

  const scheduleCommandFlush = (text: string) => {
    clearSilenceTimer();
    bufferedCommandRef.current = text;
    setLiveCaption(text);
    silenceTimerRef.current = window.setTimeout(() => {
      const toSend = bufferedCommandRef.current.trim();
      if (toSend) {
        handleCommand(toSend);
      }
    }, COMMAND_SILENCE_DELAY_MS);
  };

  useEffect(() => {
    return () => {
      handsFreeRef.current = false;
      clearSilenceTimer();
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
    rec.interimResults = true;
    return rec;
  };

  const toggleHandsFree = () => {
    if (!speechSupported) {
      toast.error('Reconhecimento de voz contínuo disponível no Chrome e Edge.');
      return;
    }

    if (isHandsFree) {
      handsFreeRef.current = false;
      wakeActiveRef.current = false;
      clearSilenceTimer();
      bufferedCommandRef.current = '';
      setLiveCaption('');
      setIsHandsFree(false);
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      return;
    }

    const rec = createRecognition(true);
    if (!rec) return;

    handsFreeRef.current = true;
    wakeActiveRef.current = false;
    bufferedCommandRef.current = '';
    sessionFinalBufferRef.current = '';
    setIsHandsFree(true);
    setIsListeningOnce(false);
    recognitionRef.current = rec;

    rec.onresult = (event) => {
      if (Date.now() < ignoreSpeechUntilRef.current) return;
      const startIndex = event.resultIndex ?? 0;
      let interim = '';

      for (let i = startIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) {
          sessionFinalBufferRef.current = `${sessionFinalBufferRef.current} ${txt}`.trim();
        } else {
          interim = `${interim} ${txt}`.trim();
        }
      }

      const fullUtterance = `${sessionFinalBufferRef.current} ${interim}`.trim();
      const currentSettings = loadVoiceSettings(userEmail);

      if (!wakeActiveRef.current) {
        const wake = extractWakeWordCommand(fullUtterance, currentSettings.assistantName);
        if (wake.matched) {
          wakeActiveRef.current = true;
          sessionFinalBufferRef.current = wake.command;
          scheduleCommandFlush(wake.command || '...');
        }
      } else {
        const nextCommand = `${sessionFinalBufferRef.current} ${interim}`.trim();
        if (nextCommand) {
          scheduleCommandFlush(nextCommand);
        }
      }

      if (!wakeActiveRef.current && sessionFinalBufferRef.current.split(/\s+/).length > 12) {
        sessionFinalBufferRef.current = sessionFinalBufferRef.current.split(/\s+/).slice(-4).join(' ');
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        handsFreeRef.current = false;
        setIsHandsFree(false);
        clearSilenceTimer();
        toast.error('Permissão de microfone negada.');
      }
    };

    rec.onend = () => {
      sessionFinalBufferRef.current = '';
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
      clearSilenceTimer();
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      }
      setIsListeningOnce(false);
      if (bufferedCommandRef.current.trim()) {
        handleCommand(bufferedCommandRef.current);
      }
      return;
    }

    if (isHandsFree) {
      handsFreeRef.current = false;
      setIsHandsFree(false);
      recognitionRef.current?.stop();
    }

    const rec = createRecognition(true);
    if (!rec) return;
    recognitionRef.current = rec;
    bufferedCommandRef.current = '';
    setLiveCaption('Ouvindo...');
    setIsListeningOnce(true);

    let finalBuffer = '';

    rec.onresult = (event) => {
      const startIndex = event.resultIndex ?? 0;
      let interim = '';
      for (let i = startIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) finalBuffer = `${finalBuffer} ${txt}`.trim();
        else interim = `${interim} ${txt}`.trim();
      }
      const combined = `${finalBuffer} ${interim}`.trim();
      if (!combined) return;
      const currentSettings = loadVoiceSettings(userEmail);
      const wake = extractWakeWordCommand(combined, currentSettings.assistantName);
      const cleanCmd = wake.matched && wake.command ? wake.command : combined;
      clearSilenceTimer();
      bufferedCommandRef.current = cleanCmd;
      setLiveCaption(cleanCmd);
      silenceTimerRef.current = window.setTimeout(() => {
        const toSend = bufferedCommandRef.current;
        rec.onresult = null;
        rec.stop();
        setIsListeningOnce(false);
        handleCommand(toSend);
      }, COMMAND_SILENCE_DELAY_MS);
    };

    rec.onerror = () => {
      clearSilenceTimer();
      setIsListeningOnce(false);
      setLiveCaption('');
    };

    rec.onend = () => {
      setIsListeningOnce(false);
    };

    try {
      rec.start();
    } catch {
      setIsListeningOnce(false);
      setLiveCaption('');
    }
  };

  useEffect(() => {
    const onTriggerFromHeader = () => {
      startSingleVoiceCommand();
    };
    window.addEventListener('ordo-voice-command-trigger', onTriggerFromHeader);
    return () => {
      window.removeEventListener('ordo-voice-command-trigger', onTriggerFromHeader);
    };
  });

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('ordo-voice-listening-change', { detail: { isListening: isListeningOnce } }));
  }, [isListeningOnce]);

  return (
    <>
      {liveCaption && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-white px-4 py-3 shadow-xl md:bottom-24 md:left-auto md:right-6 md:w-96 dark:border-emerald-900/60 dark:bg-card">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Capturando fala (envia após pausa de 2s)
            </p>
            <p className="truncate text-sm font-bold text-slate-800 dark:text-foreground">
              {liveCaption}
            </p>
          </div>
          {bufferedCommandRef.current.trim() && bufferedCommandRef.current !== '...' && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                clearSilenceTimer();
                const toSend = bufferedCommandRef.current;
                if (isListeningOnce && recognitionRef.current) {
                  recognitionRef.current.onresult = null;
                  recognitionRef.current.stop();
                  setIsListeningOnce(false);
                }
                handleCommand(toSend);
              }}
              className="h-8 shrink-0 gap-1 rounded-xl px-2.5 text-xs font-black"
            >
              <Send className="h-3 w-3" />
              Enviar
            </Button>
          )}
        </div>
      )}

      {pendingAction && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 left-4 z-50 mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl md:bottom-24 md:left-auto md:right-6 md:w-96 dark:border-border dark:bg-card">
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

      {/* No mobile o botão de voz fica integrado no MainHeader para nunca sobrepor botões/cards */}
      <div className="hidden md:flex fixed bottom-6 right-6 z-40 items-center gap-2">
        {speechSupported && (
          <button
            type="button"
            onClick={toggleHandsFree}
            title={
              isHandsFree
                ? `Mãos livres ativo (diga "${settings.assistantName}...")`
                : `Ativar escuta contínua ("${settings.assistantName}...")`
            }
            className={`hidden sm:flex h-12 items-center gap-2 rounded-full border px-4 text-xs font-black shadow-lg transition-all ${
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
