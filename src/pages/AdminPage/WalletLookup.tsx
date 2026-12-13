import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Gift, Minus, Plus, QrCode, Search, X } from "lucide-react";
import { toast } from "@pheralb/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isVisitCardCode, stampGoal, surpriseRewards } from "@/lib/visitCard";
import { supabase } from "@/supabase/client";
import { adminResponseStatus } from "./types";

type WalletSummary = {
  id?: string;
  full_name: string;
  card_code: string;
  balance: number;
  visits_count?: number;
  redemptions_count?: number;
};

type DetectedBarcode = { rawValue?: string };
type BarcodeDetectorInstance = { detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]> };
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorInstance;

const getBarcodeDetector = (): BarcodeDetectorCtor | undefined =>
  (window as Window & { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;

const extractCardCode = (raw: string): string | null => {
  const upper = raw.trim().toUpperCase();
  const match = upper.match(/MC-[A-Z0-9]{3,12}/);
  if (match && isVisitCardCode(match[0])) return match[0];
  if (/^[A-Z0-9]{5}$/.test(upper)) return `MC-${upper}`;
  return null;
};

interface WalletLookupProps {
  adminSession: string;
  onSessionExpired: () => void;
  onWalletChanged?: () => void;
  autoStartTrigger?: number;
}

export const WalletLookup = ({
  adminSession,
  onSessionExpired,
  onWalletChanged,
  autoStartTrigger = 0,
}: WalletLookupProps) => {
  const [codeInput, setCodeInput] = useState("");
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [lookupMessage, setLookupMessage] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastHandledTriggerRef = useRef(0);
  const canScanCamera = typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopScanner = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setIsScanning(false);
  }, []);

  useEffect(() => () => stopScanner(), [stopScanner]);

  const lookupWallet = useCallback(
    async (rawCode?: string) => {
      const code = extractCardCode(rawCode ?? codeInput);
      if (!code) {
        setWallet(null);
        setLookupMessage("Ingresa un código válido (ej. MC-A7K9P o A7K9P).");
        return;
      }

      setCodeInput(code);
      setLookupMessage("");
      setIsSearching(true);
      try {
        const { data, error } = await supabase.functions.invoke<{ wallet: WalletSummary | null }>("admin-reservations", {
          body: { action: "wallet", token: adminSession, cardCode: code },
        });
        if (adminResponseStatus(error) === 401) {
          onSessionExpired();
          return;
        }
        if (error || !data) throw error ?? new Error("Respuesta vacía");

        if (!data.wallet) {
          setWallet(null);
          setLookupMessage("No se encontró ninguna tarjeta con ese código.");
          return;
        }
        setWallet(data.wallet);
      } catch (error) {
        console.error("Error consultando tarjeta:", error);
        setLookupMessage("No se pudo consultar la tarjeta. Inténtalo de nuevo.");
      } finally {
        setIsSearching(false);
      }
    },
    [adminSession, codeInput, onSessionExpired],
  );

  const startScanner = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setLookupMessage("Este navegador no permite acceso a la cámara. Puedes escribir el código manualmente.");
      return;
    }

    stopScanner();
    setLookupMessage("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setIsScanning(true);

      const Detector = getBarcodeDetector();
      const detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;
      const jsQR = detector ? null : (await import("jsqr")).default;
      const canvas = detector ? null : document.createElement("canvas");
      const ctx = canvas ? canvas.getContext("2d", { willReadFrequently: true }) : null;
      let lastDecodeAt = 0;

      const handleDetected = (found: string) => {
        try {
          navigator.vibrate?.(60);
        } catch {
          // Vibración no soportada en todos los navegadores.
        }
        stopScanner();
        void lookupWallet(found);
      };

      const scanFrame = async (timestamp: number) => {
        if (!streamRef.current) return;
        const video = videoRef.current;
        if (video && video.srcObject !== stream) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        if (video && video.readyState >= 2 && video.videoWidth > 0 && timestamp - lastDecodeAt >= 110) {
          lastDecodeAt = timestamp;
          try {
            if (detector) {
              const codes = await detector.detect(video);
              for (const item of codes) {
                const found = item.rawValue ? extractCardCode(item.rawValue) : null;
                if (found) {
                  handleDetected(found);
                  return;
                }
              }
            } else if (jsQR && canvas && ctx) {
              const maxSide = 640;
              const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
              const w = Math.max(1, Math.floor(video.videoWidth * scale));
              const h = Math.max(1, Math.floor(video.videoHeight * scale));
              if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
              }
              ctx.drawImage(video, 0, 0, w, h);
              const imageData = ctx.getImageData(0, 0, w, h);
              const decoded = jsQR(imageData.data, w, h, { inversionAttempts: "dontInvert" });
              const found = decoded?.data ? extractCardCode(decoded.data) : null;
              if (found) {
                handleDetected(found);
                return;
              }
            }
          } catch {
            // Reintenta en el siguiente frame si la cámara aún enfoca.
          }
        }
        if (streamRef.current) {
          rafRef.current = requestAnimationFrame(ts => void scanFrame(ts));
        }
      };

      rafRef.current = requestAnimationFrame(ts => void scanFrame(ts));
    } catch (error) {
      console.error("Error abriendo cámara:", error);
      stopScanner();
      const name = error instanceof Error ? error.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setLookupMessage("Permiso de cámara denegado. Actívalo en tu navegador o escribe el código manualmente.");
      } else if (name === "NotFoundError") {
        setLookupMessage("No se detectó cámara en este dispositivo. Escribe el código manualmente.");
      } else {
        setLookupMessage("No se pudo abrir la cámara. Puedes escribir el código manualmente.");
      }
    }
  }, [lookupWallet, stopScanner]);

  useEffect(() => {
    if (autoStartTrigger > 0 && autoStartTrigger !== lastHandledTriggerRef.current) {
      lastHandledTriggerRef.current = autoStartTrigger;
      void startScanner();
    }
  }, [autoStartTrigger, startScanner]);

  const addWalkinStamp = async () => {
    if (!wallet || isMutating) return;
    setIsMutating(true);
    try {
      const { data, error } = await supabase.functions.invoke<{ ok: boolean; balance?: number; reason?: string }>(
        "admin-reservations",
        { body: { action: "stamp", token: adminSession, cardCode: wallet.card_code } },
      );
      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      if (!data.ok) {
        toast.error({ text: "No se pudo sumar el sello", description: "La tarjeta no fue encontrada." });
        return;
      }

      const nextBalance = data.balance ?? wallet.balance + 1;
      setWallet({
        ...wallet,
        balance: nextBalance,
        visits_count: typeof wallet.visits_count === "number" ? wallet.visits_count + 1 : wallet.visits_count,
      });
      onWalletChanged?.();
      toast.success({
        text: "+1 sello agregado",
        description: `${wallet.full_name || wallet.card_code} ahora tiene ${nextBalance} / ${stampGoal} sellos.`,
      });
    } catch (error) {
      console.error("Error sumando sello:", error);
      toast.error({ text: "Error al sumar sello", description: "Inténtalo de nuevo." });
    } finally {
      setIsMutating(false);
    }
  };

  const removeStamp = async () => {
    if (!wallet?.id || isMutating || wallet.balance <= 0) return;
    setIsMutating(true);
    try {
      const { data, error } = await supabase.functions.invoke<{
        ok: boolean;
        balance?: number;
        visits_count?: number;
        reason?: string;
      }>("admin-reservations", {
        body: { action: "remove_stamp", token: adminSession, userId: wallet.id },
      });
      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      if (!data.ok) {
        toast.warning({
          text: "No se pudo quitar el sello",
          description: data.reason === "no_stamps" ? "Esta tarjeta ya tiene 0 sellos." : "Tarjeta no encontrada.",
        });
        return;
      }

      const nextBalance = data.balance ?? Math.max(wallet.balance - 1, 0);
      setWallet({
        ...wallet,
        balance: nextBalance,
        visits_count: data.visits_count ?? wallet.visits_count,
      });
      onWalletChanged?.();
      toast.success({
        text: "−1 sello eliminado",
        description: `${wallet.full_name || wallet.card_code} ahora tiene ${nextBalance} / ${stampGoal} sellos.`,
      });
    } catch (error) {
      console.error("Error quitando sello:", error);
      toast.error({ text: "Error al quitar sello", description: "Inténtalo de nuevo." });
    } finally {
      setIsMutating(false);
    }
  };

  const redeemReward = async (reward: (typeof surpriseRewards)[number]) => {
    if (!wallet || isMutating || wallet.balance < stampGoal) return;
    setIsMutating(true);
    try {
      const { data, error } = await supabase.functions.invoke<{ ok: boolean; balance?: number; reason?: string }>(
        "admin-reservations",
        { body: { action: "redeem", token: adminSession, cardCode: wallet.card_code, reward } },
      );
      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      if (!data.ok) {
        toast.warning({
          text: "No se pudo canjear",
          description: data.reason === "insufficient_stamps" ? "El cliente no tiene sellos suficientes." : "Tarjeta no encontrada.",
        });
        if (typeof data.balance === "number") setWallet({ ...wallet, balance: data.balance });
        return;
      }

      const nextBalance = data.balance ?? 0;
      setWallet({
        ...wallet,
        balance: nextBalance,
        redemptions_count: typeof wallet.redemptions_count === "number" ? wallet.redemptions_count + 1 : wallet.redemptions_count,
      });
      onWalletChanged?.();
      toast.success({
        text: `Premio entregado: ${reward}`,
        description: `La tarjeta de ${wallet.full_name || wallet.card_code} se reinició a ${nextBalance} / ${stampGoal} sellos.`,
      });
    } catch (error) {
      console.error("Error canjeando regalo:", error);
      toast.error({ text: "Error al canjear", description: "No se pudo registrar el canje. Inténtalo de nuevo." });
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-[#1c1c22] p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-bold text-white">
            <QrCode className="size-5 text-spray-orange" />
            Buscar o escanear tarjeta (QR)
          </h3>
          <p className="mt-0.5 text-xs text-gray-400">
            Escanea el QR del cliente o pega su código para sumar/quitar sellos o canjear un regalo.
          </p>
        </div>
        {canScanCamera && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => (isScanning ? stopScanner() : void startScanner())}
            className="h-10 cursor-pointer border-white/15 bg-[#121216] text-gray-200 hover:border-spray-orange hover:text-spray-orange"
          >
            {isScanning ? <X className="mr-1.5 size-4" /> : <Camera className="mr-1.5 size-4" />}
            {isScanning ? "Cerrar cámara" : "Escanear QR"}
          </Button>
        )}
      </div>

      {isScanning && (
        <div className="relative mb-4 overflow-hidden rounded-2xl border border-spray-orange/40 bg-black shadow-lg">
          <div className="relative aspect-[4/3] w-full sm:aspect-video">
            <video ref={videoRef} playsInline muted className="size-full object-cover" />
            {/* Marco guía para apuntar el QR */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="relative size-44 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] sm:size-52">
                <span className="absolute top-0 left-0 size-6 rounded-tl-xl border-t-3 border-l-3 border-spray-orange" />
                <span className="absolute top-0 right-0 size-6 rounded-tr-xl border-t-3 border-r-3 border-spray-orange" />
                <span className="absolute bottom-0 left-0 size-6 rounded-bl-xl border-b-3 border-l-3 border-spray-orange" />
                <span className="absolute right-0 bottom-0 size-6 rounded-br-xl border-r-3 border-b-3 border-spray-orange" />
              </div>
            </div>
          </div>
          <p className="py-2.5 text-center text-xs font-medium text-gray-200">
            Apunta la cámara al código QR de la tarjeta del cliente
          </p>
        </div>
      )}

      <form
        onSubmit={event => {
          event.preventDefault();
          void lookupWallet();
        }}
        className="space-y-2"
      >
        <Label htmlFor="admin-card-code" className="block text-xs font-bold tracking-wide text-gray-300 uppercase">
          Código de tarjeta
        </Label>
        <div className="flex gap-2">
          <Input
            id="admin-card-code"
            value={codeInput}
            onChange={event => setCodeInput(event.target.value)}
            placeholder="MC-A7K9P"
            className="h-11 min-w-0 flex-1 border-white/10 bg-[#121216] font-mono text-base text-white uppercase placeholder-gray-500 focus-visible:border-spray-orange sm:text-sm"
          />
          <Button
            type="submit"
            disabled={isSearching}
            className="h-11 shrink-0 cursor-pointer bg-gradient-to-r from-spray-orange to-electric-blue px-3 font-bold text-white hover:opacity-90 sm:px-4"
            aria-label="Buscar tarjeta"
          >
            <Search className="size-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Buscar</span>
          </Button>
        </div>
      </form>

      {lookupMessage && <p className="mt-3 text-sm text-amber-300">{lookupMessage}</p>}

      {wallet && (
        <div className="mt-5 space-y-4 rounded-xl border border-white/10 bg-[#121216] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate text-lg font-bold text-white">{wallet.full_name || "Cliente registrado"}</p>
              <p className="font-mono text-xs text-gray-400">{wallet.card_code}</p>
            </div>
            <div className="grid w-full grid-cols-3 gap-2 text-center sm:flex sm:w-auto sm:items-center">
              {typeof wallet.visits_count === "number" && (
                <div className="rounded-lg border border-white/10 bg-[#1c1c22] px-2.5 py-1.5 sm:px-3">
                  <p className="text-[11px] text-gray-400">Visitas</p>
                  <p className="text-base font-bold text-white tabular-nums">{wallet.visits_count}</p>
                </div>
              )}
              {typeof wallet.redemptions_count === "number" && (
                <div className="rounded-lg border border-white/10 bg-[#1c1c22] px-2.5 py-1.5 sm:px-3">
                  <p className="text-[11px] text-gray-400">Regalos</p>
                  <p className="text-base font-bold text-spray-orange tabular-nums">{wallet.redemptions_count}</p>
                </div>
              )}
              <div className="rounded-lg border border-white/10 bg-[#1c1c22] px-2.5 py-1.5 sm:px-3">
                <p className="text-[11px] text-gray-400">Sellos</p>
                <p className="text-base font-bold text-electric-blue tabular-nums">
                  {wallet.balance} <span className="text-xs text-gray-400">/ {stampGoal}</span>
                </p>
              </div>
            </div>
          </div>

          {wallet.balance >= stampGoal && (
            <div className="space-y-3 rounded-xl border border-neon-green/35 bg-neon-green/10 p-3.5 sm:p-4">
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-neon-green">
                  <Gift className="size-4 shrink-0" />
                  ¡Premio listo para entregar! ({wallet.balance} / {stampGoal} sellos)
                </p>
                <p className="text-xs leading-relaxed text-gray-200">
                  Entrega el regalo sorpresa al cliente y pulsa una opción para confirmar. Su tarjeta se reiniciará
                  automáticamente a <strong className="text-white">0 / {stampGoal} sellos</strong>.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
                {surpriseRewards.map(reward => (
                  <Button
                    key={reward}
                    type="button"
                    disabled={isMutating}
                    onClick={() => void redeemReward(reward)}
                    className="h-11 cursor-pointer bg-gradient-to-r from-spray-orange to-urban-purple font-bold text-white hover:opacity-90"
                  >
                    <Gift className="mr-1.5 size-4" />
                    Entregar {reward} (reinicia a 0)
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void removeStamp()}
              disabled={isMutating || !wallet.id || wallet.balance <= 0}
              className="h-11 cursor-pointer border-red-500/30 bg-red-500/10 font-bold text-red-300 hover:border-red-400 hover:bg-red-500/20 hover:text-white disabled:opacity-40"
            >
              <Minus className="mr-1.5 size-4" />
              Quitar 1 sello
            </Button>
            <Button
              type="button"
              onClick={() => void addWalkinStamp()}
              disabled={isMutating || wallet.balance >= stampGoal}
              title={wallet.balance >= stampGoal ? "Canjea primero el premio para reiniciar a 0" : "Sumar 1 sello"}
              className="h-11 cursor-pointer bg-green-600 font-bold text-white hover:bg-green-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="mr-1.5 size-4" />
              {wallet.balance >= stampGoal ? "Premio pendiente de canje" : "Sumar 1 sello"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
