import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";

export function playBeep(success = true): void {
  try {
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    if (success) {
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.12);
    } else {
      osc.frequency.setValueAtTime(220, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.25);
    }
  } catch (_) {}
}

export async function startBarcodeScanner(
  videoEl: HTMLVideoElement,
  onScan: (text: string) => void,
  codeReaderInstance?: BrowserMultiFormatReader
): Promise<{
  reader: BrowserMultiFormatReader;
  controls: IScannerControls;
}> {
  const reader = codeReaderInstance || new BrowserMultiFormatReader();
  const constraints: MediaStreamConstraints = {
    video: {
      facingMode: { ideal: "environment" },
      width: { min: 640, ideal: 1280 },
      height: { min: 480, ideal: 720 }
    },
    audio: false
  };

  const controls = await reader.decodeFromConstraints(
    constraints,
    videoEl,
    (result) => {
      if (result) {
        const text = result.getText();
        if (text && text.trim()) {
          onScan(text.trim());
        }
      }
    }
  );

  return { reader, controls };
}

export function stopBarcodeScanner(
  videoEl: HTMLVideoElement | null,
  controls: IScannerControls | null
): void {
  if (controls) {
    try {
      controls.stop();
    } catch (_) {}
  }
  if (videoEl && videoEl.srcObject) {
    try {
      const stream = videoEl.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
    } catch (_) {}
    videoEl.srcObject = null;
  }
}

export function checkTorchAvailability(videoEl: HTMLVideoElement | null): boolean {
  try {
    if (videoEl && videoEl.srcObject) {
      const stream = videoEl.srcObject as MediaStream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities = (track as any).getCapabilities?.();
        return Boolean(capabilities?.torch);
      }
    }
  } catch (_) {}
  return false;
}

export async function toggleTorchLight(
  videoEl: HTMLVideoElement | null,
  currentState: boolean
): Promise<boolean> {
  try {
    if (videoEl && videoEl.srcObject) {
      const stream = videoEl.srcObject as MediaStream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        const nextState = !currentState;
        await (track as any).applyConstraints({
          advanced: [{ torch: nextState }]
        });
        return nextState;
      }
    }
  } catch (e) {
    console.warn("Gagal mengubah status torch:", e);
  }
  return currentState;
}
