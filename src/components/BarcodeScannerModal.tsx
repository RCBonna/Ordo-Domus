import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Barcode, Camera, Loader2, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  lookupProductByBarcode,
  parseScannedCode,
  type BarcodeProductLookupResult,
} from '../lib/barcodeLookup';

interface NativeBarcodeDetector {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeScannerModalProps {
  isOpen: boolean;
  unidadeId?: string;
  onClose: () => void;
  onProductFound: (product: BarcodeProductLookupResult) => void;
  onNfceDetected?: (accessKey: string, rawUrl: string) => void;
}

export function BarcodeScannerModal({
  isOpen,
  unidadeId,
  onClose,
  onProductFound,
  onNfceDetected,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [detectorSupported] = useState(
    () => typeof window !== 'undefined' && 'BarcodeDetector' in window,
  );

  const handleResolvedRawCode = async (rawValue: string) => {
    const parsed = parseScannedCode(rawValue);
    setErrorMessage(null);

    if (parsed.kind === 'nfce') {
      setStatusMessage(`QR de NFC-e identificado (chave ${parsed.accessKey.slice(0, 12)}...).`);
      onNfceDetected?.(parsed.accessKey, parsed.rawUrl);
      onClose();
      return;
    }

    if (parsed.kind !== 'ean') {
      setErrorMessage('Código inválido. Digite um código de barras (8 a 14 dígitos) ou leia o QR de uma NFC-e.');
      return;
    }

    setIsLookingUp(true);
    setStatusMessage(`Consultando código ${parsed.code}...`);
    try {
      const found = await lookupProductByBarcode(parsed.code, unidadeId);
      if (found) {
        onProductFound(found);
        onClose();
      } else {
        setErrorMessage(`Produto ${parsed.code} não encontrado no catálogo. Você pode registrar por foto ou texto.`);
        setStatusMessage(null);
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setManualCode('');
      setErrorMessage(null);
      setStatusMessage(null);
      setIsCameraActive(false);
      return;
    }

    if (!detectorSupported || !navigator.mediaDevices?.getUserMedia) {
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setIsCameraActive(true);
        }

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector: new (opts?: { formats: string[] }) => NativeBarcodeDetector;
          }
        ).BarcodeDetector;
        const detector = new BarcodeDetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'qr_code'],
        });

        let lastScanTime = 0;
        const scanFrame = async (now: number) => {
          if (cancelled) return;
          if (now - lastScanTime > 350 && videoRef.current && videoRef.current.readyState >= 2) {
            lastScanTime = now;
            try {
              const codes = await detector.detect(videoRef.current);
              const hit = codes.find((c) => c.rawValue)?.rawValue;
              if (hit) {
                cancelled = true;
                stream?.getTracks().forEach((t) => t.stop());
                setIsCameraActive(false);
                void handleResolvedRawCode(hit);
                return;
              }
            } catch {
              // Ignora erros transitórios de frame
            }
          }
          rafId = window.requestAnimationFrame(scanFrame);
        };
        rafId = window.requestAnimationFrame(scanFrame);
      } catch {
        setIsCameraActive(false);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [isOpen, detectorSupported]);

  if (!isOpen) return null;

  const modal = (
    <div className="fixed inset-0 z-[130] overflow-y-auto overscroll-contain bg-slate-950/60 backdrop-blur-sm">
      <div
        onClick={onClose}
        className="flex min-h-full items-end sm:items-center justify-center p-0 sm:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-border dark:bg-card"
        >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Barcode className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-foreground">
                Código de Barras / QR
              </h3>
              <p className="text-xs font-medium text-slate-500 dark:text-muted-foreground">
                Cadastro instantâneo sem gastar cota de IA
              </p>
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Fechar leitor">
            <X className="h-5 w-5" />
          </Button>
        </div>

        {detectorSupported && (
          <div className="relative mb-4 overflow-hidden rounded-2xl bg-slate-950 aspect-[4/3] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${isCameraActive ? 'opacity-100' : 'opacity-0'}`}
            />
            {!isCameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-slate-300">
                <Camera className="h-8 w-8 opacity-60" />
                <p className="text-xs font-semibold">
                  Aponte a câmera para o código de barras ou digite o número abaixo.
                </p>
              </div>
            )}
            {isCameraActive && (
              <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-emerald-400/90 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleResolvedRawCode(manualCode);
          }}
          className="space-y-3"
        >
          <div className="flex gap-2">
            <Input
              type="text"
              inputMode="numeric"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Digite o código EAN (ex.: 7891000100103)"
              disabled={isLookingUp}
              className="rounded-xl text-base sm:text-sm font-mono"
            />
            <Button type="submit" disabled={isLookingUp || !manualCode.trim()} className="rounded-xl px-4">
              {isLookingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            </Button>
          </div>
        </form>

        {statusMessage && (
          <p className="mt-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">{statusMessage}</p>
        )}
        {errorMessage && (
          <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">{errorMessage}</p>
        )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
}
