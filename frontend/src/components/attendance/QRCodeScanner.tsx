import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";


type QRCodeScannerProps = {
  onClose?: () => void;
  onScanError?: (message: string) => void;
  onScanSuccess: (decodedText: string) => void;
};

let activeAttendanceScannerInstanceId: string | null = null;

export default function QRCodeScanner({
  onClose,
  onScanError,
  onScanSuccess,
}: QRCodeScannerProps) {
  const scannerIdRef = useRef(`attendance-qr-reader-${Math.random().toString(36).slice(2)}`);
  const scannerContainerRef = useRef<HTMLDivElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const generationRef = useRef(0);
  const isRunningRef = useRef(false);
  const isStartingRef = useRef(false);
  const isMountedRef = useRef(false);
  const hasScannedRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const cleanupPromiseRef = useRef<Promise<void> | null>(null);
  const cleanupTimeoutsRef = useRef<number[]>([]);
  const onScanSuccessRef = useRef(onScanSuccess);
  const onScanErrorRef = useRef(onScanError);
  const [cameraError, setCameraError] = useState("");
  const [isStarting, setIsStarting] = useState(true);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    onScanSuccessRef.current = onScanSuccess;
    onScanErrorRef.current = onScanError;
  }, [onScanError, onScanSuccess]);

  const forceStopCameraTracks = useCallback((options: { allowGlobal?: boolean } = {}) => {
    let stoppedTracks = 0;
    const stopStream = (stream: MediaStream | null) => {
      stream?.getTracks().forEach((track) => {
        try {
          track.stop();
          stoppedTracks += 1;
        } catch {
          // Ignore browser media teardown errors.
        }
      });
    };

    stopStream(activeStreamRef.current);
    activeStreamRef.current = null;

    const scopedVideos = Array.from(
      scannerContainerRef.current?.querySelectorAll("video") ?? [],
    );
    const videos = scopedVideos.length > 0
      ? scopedVideos
      : options.allowGlobal
        ? Array.from(document.querySelectorAll("video"))
        : [];

    videos.forEach((video) => {
      const stream = video.srcObject instanceof MediaStream ? video.srcObject : null;
      stopStream(stream);
      try {
        video.pause();
        video.srcObject = null;
        video.removeAttribute("src");
        video.load();
      } catch {
        // Ignore video cleanup errors.
      }
    });

    if (stoppedTracks > 0) {
      console.debug(`QR scanner cleanup stopped ${stoppedTracks} camera track${stoppedTracks === 1 ? "" : "s"}.`);
    }
  }, []);

  const stopScanner = useCallback(async (_reason?: string) => {
    const generation = generationRef.current;
    if (isStartingRef.current && !isRunningRef.current) {
      stopRequestedRef.current = true;
      forceStopCameraTracks({ allowGlobal: false });
      scheduleTrackCleanup(
        cleanupTimeoutsRef,
        generationRef,
        generation,
        scannerIdRef.current,
        () => !isRunningRef.current && !isStartingRef.current,
        forceStopCameraTracks,
      );
      return;
    }
    if (cleanupPromiseRef.current) {
      return cleanupPromiseRef.current;
    }

    cleanupPromiseRef.current = (async () => {
      console.debug("QR scanner cleanup started.");
      const scanner = scannerRef.current;
      try {
        if (scanner && isRunningRef.current) {
          await scanner.stop();
        }
      } catch {
        // Ignore stop errors when the scanner has already stopped.
      }
      try {
        if (scanner) {
          await scanner.clear();
        }
      } catch {
        // Ignore clear errors from browser media teardown.
      } finally {
        isRunningRef.current = false;
        isStartingRef.current = false;
        forceStopCameraTracks({ allowGlobal: false });
        scheduleTrackCleanup(
          cleanupTimeoutsRef,
          generationRef,
          generation,
          scannerIdRef.current,
          () => !isRunningRef.current && !isStartingRef.current,
          forceStopCameraTracks,
        );
        scannerRef.current = null;
        stopRequestedRef.current = false;
        cleanupPromiseRef.current = null;
      }
    })();

    return cleanupPromiseRef.current;
  }, [forceStopCameraTracks]);

  const handleDecodedText = useCallback(async (decodedText: string) => {
    if (hasScannedRef.current) return;
    hasScannedRef.current = true;
    await stopScanner("scan-success");
    onScanSuccessRef.current(decodedText);
  }, [stopScanner]);

  const startScanner = useCallback(async (isCancelled: () => boolean) => {
    if (scannerRef.current || isStartingRef.current || isRunningRef.current) return;
    clearTrackCleanupTimeouts(cleanupTimeoutsRef);
    generationRef.current += 1;
    activeAttendanceScannerInstanceId = scannerIdRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      const message = "Camera could not be started. Please check camera permissions and try again.";
      setCameraError(message);
      setIsStarting(false);
      onScanErrorRef.current?.(message);
      return;
    }

    isStartingRef.current = true;
    stopRequestedRef.current = false;
    hasScannedRef.current = false;
    if (isMountedRef.current) {
      setIsStarting(true);
      setCameraError("");
    }

    await nextAnimationFrame();
    if (isCancelled()) {
      isStartingRef.current = false;
      return;
    }

    const container = document.getElementById(scannerIdRef.current);
    if (!container) {
      isStartingRef.current = false;
      if (isMountedRef.current && !isCancelled()) {
        const message = "Camera could not be started. Please check camera permissions and try again.";
        setCameraError(message);
        setIsStarting(false);
        onScanErrorRef.current?.(message);
      }
      return;
    }

    const scanner = new Html5Qrcode(scannerIdRef.current, {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      verbose: false,
      useBarCodeDetectorIfSupported: true,
    });
    scannerRef.current = scanner;

    try {
      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 20,
          qrbox: scannerQrbox,
          aspectRatio: 1,
          disableFlip: true,
          videoConstraints: {
            facingMode: { ideal: "environment" },
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
        },
        (decodedText) => {
          void handleDecodedText(decodedText);
        },
        () => undefined,
      );
      isRunningRef.current = true;
      isStartingRef.current = false;
      activeStreamRef.current = findScannerVideoStream(scannerContainerRef.current);
      if (isCancelled() || stopRequestedRef.current) {
        await stopScanner("cancelled-after-start");
        return;
      }
      if (isMountedRef.current) {
        setIsStarting(false);
      }
    } catch (error) {
      console.error("Attendance QR scanner failed to start", error);
      const generation = generationRef.current;
      try {
        await scanner.clear();
      } catch {
        // Ignore cleanup errors from a scanner that failed during startup.
      }
      scannerRef.current = null;
      isRunningRef.current = false;
      isStartingRef.current = false;
      forceStopCameraTracks({ allowGlobal: false });
      scheduleTrackCleanup(
        cleanupTimeoutsRef,
        generationRef,
        generation,
        scannerIdRef.current,
        () => !isRunningRef.current && !isStartingRef.current,
        forceStopCameraTracks,
      );
      stopRequestedRef.current = false;
      if (!isCancelled() && isMountedRef.current) {
        const message = "Camera could not be started. Please check camera permissions and try again.";
        setCameraError(message);
        setIsStarting(false);
        onScanErrorRef.current?.(message);
      }
    }
  }, [forceStopCameraTracks, handleDecodedText, stopScanner]);

  useEffect(() => {
    let cancelled = false;
    let frameId: number | null = window.requestAnimationFrame(() => {
      frameId = null;
      void startScanner(() => cancelled);
    });
    isMountedRef.current = true;

    return () => {
      cancelled = true;
      isMountedRef.current = false;
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      clearTrackCleanupTimeouts(cleanupTimeoutsRef);
      forceStopCameraTracks({ allowGlobal: true });
      void stopScanner("unmount");
    };
  }, [forceStopCameraTracks, startScanner, stopScanner]);

  async function handleClose() {
    if (isClosing) return;
    setIsClosing(true);
    isMountedRef.current = false;
    await stopScanner("close");
    onClose?.();
  }

  return (
    <div ref={scannerContainerRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6">
      <div className="w-full max-w-[520px] overflow-hidden rounded-[24px] border border-gray-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
          <div>
            <span className="inline-flex items-center gap-2 text-lg font-black text-gray-900">
              <Camera size={19} />
              Scan Branch QR
            </span>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              Point the camera at the branch attendance QR code.
            </p>
          </div>
          {onClose ? (
            <button
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-200 text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
              disabled={isClosing}
              type="button"
              onClick={() => void handleClose()}
            >
              <X size={16} />
            </button>
          ) : null}
        </div>

        {isStarting ? (
          <div className="px-5 py-3 text-sm font-semibold text-gray-500">
            Starting camera...
          </div>
        ) : null}
        {cameraError ? (
          <div className="mx-5 mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {cameraError}
          </div>
        ) : null}

        <div className="p-5">
          <div className="relative mx-auto aspect-square w-full max-w-[360px] overflow-hidden rounded-2xl border border-gray-200 bg-gray-950 shadow-inner">
            <div className="pointer-events-none absolute inset-4 z-10 rounded-xl border-2 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.24)]" />
            <div
              className={[
                "h-full w-full overflow-hidden",
                "[&_canvas]:!h-full [&_canvas]:!w-full",
                "[&_div]:!max-w-full [&_div]:!overflow-hidden",
                "[&_img]:!max-w-full",
                "[&_video]:!h-full [&_video]:!w-full [&_video]:!object-cover",
              ].join(" ")}
              id={scannerIdRef.current}
            />
          </div>
          <p className="mt-4 text-center text-xs font-semibold text-gray-500">
            Keep the QR inside the frame. Camera access requires HTTPS or localhost.
          </p>
        </div>
      </div>
    </div>
  );
}


function nextAnimationFrame() {
  return new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}


function findScannerVideoStream(container: HTMLElement | null) {
  const video = container?.querySelector("video");
  return video?.srcObject instanceof MediaStream ? video.srcObject : null;
}


function scheduleTrackCleanup(
  timeoutsRef: MutableRefObject<number[]>,
  generationRef: MutableRefObject<number>,
  generation: number,
  instanceId: string,
  shouldRun: () => boolean,
  cleanup: (options?: { allowGlobal?: boolean }) => void,
) {
  clearTrackCleanupTimeouts(timeoutsRef);
  [250, 750].forEach((delay) => {
    const timeoutId = window.setTimeout(() => {
      if (
        generationRef.current === generation
        && activeAttendanceScannerInstanceId === instanceId
        && shouldRun()
      ) {
        cleanup({ allowGlobal: delay >= 750 });
      }
      timeoutsRef.current = timeoutsRef.current.filter((id) => id !== timeoutId);
    }, delay);
    timeoutsRef.current.push(timeoutId);
  });
}


function clearTrackCleanupTimeouts(timeoutsRef: MutableRefObject<number[]>) {
  timeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
  timeoutsRef.current = [];
}


function scannerQrbox(viewfinderWidth: number, viewfinderHeight: number) {
  const edge = Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72);
  return { height: edge, width: edge };
}
