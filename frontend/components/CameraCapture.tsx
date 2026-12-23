"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Loader2, RotateCcw, Trash2, X } from "lucide-react";
import { Button, cn } from "@/components/ui";

function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser does not support camera access. Use a recent browser on localhost or HTTPS.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setActive(true);
    } catch (err) {
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access in your browser and try again."
          : err instanceof Error && err.name === "NotFoundError"
            ? "No camera was found on this device."
            : err instanceof Error
              ? err.message
              : "Unable to start the camera.";
      setError(message);
      stop();
    } finally {
      setStarting(false);
    }
  }, [stop]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const capture = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    const maxWidth = 900;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  }, []);

  return { videoRef, active, starting, error, start, stop, capture };
}

function CameraFrame({
  videoRef,
  active,
  starting,
  error,
  armed,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  starting: boolean;
  error: string | null;
  armed: boolean;
}) {
  return (
    <div className="camera-frame">
      <video
        ref={videoRef}
        className={cn("camera-video", !active && "camera-video-hidden")}
        autoPlay
        playsInline
        muted
      />
      {!active && (
        <div className="camera-empty">
          {starting ? (
            <>
              <Loader2 className="h-7 w-7 animate-spin" />
              <p>Starting camera…</p>
            </>
          ) : (
            <>
              <CameraOff className="h-8 w-8" />
              <p>{error || "Camera is off"}</p>
              <small>Your camera feed never leaves this device except when you capture an image.</small>
            </>
          )}
        </div>
      )}
      {active && (
        <>
          <div className="camera-guided" aria-hidden="true" />
          <span className="camera-live">
            <span className="live-dot" /> Live
          </span>
          <span className={cn("camera-scanline", armed && "camera-scanline-armed")} />
        </>
      )}
    </div>
  );
}

export function LiveCamera({
  onCapture,
  busy = false,
  captureLabel = "Capture & recognise",
  disabled = false,
}: {
  onCapture: (image: string) => void;
  busy?: boolean;
  captureLabel?: string;
  disabled?: boolean;
}) {
  const camera = useCamera();
  const [flash, setFlash] = useState(false);

  const take = () => {
    const image = camera.capture();
    if (!image) return;
    setFlash(true);
    setTimeout(() => setFlash(false), 350);
    onCapture(image);
  };

  return (
    <div>
      <CameraFrame
        videoRef={camera.videoRef}
        active={camera.active}
        starting={camera.starting}
        error={camera.error}
        armed={flash}
      />
      <div className="camera-controls">
        {!camera.active ? (
          <Button onClick={camera.start} loading={camera.starting} icon={<Camera className="h-4 w-4" />}>
            Start camera
          </Button>
        ) : (
          <>
            <Button
              onClick={take}
              loading={busy}
              disabled={disabled}
              icon={<Camera className="h-4 w-4" />}
            >
              {captureLabel}
            </Button>
            <Button variant="secondary" onClick={camera.stop} icon={<CameraOff className="h-4 w-4" />}>
              Stop camera
            </Button>
          </>
        )}
      </div>
      {camera.error && <p className="field-error mt-3">{camera.error}</p>}
    </div>
  );
}

export function FaceRegistrationCamera({
  images,
  onChange,
  max = 4,
  busy = false,
}: {
  images: string[];
  onChange: (images: string[]) => void;
  max?: number;
  busy?: boolean;
}) {
  const camera = useCamera();

  const take = () => {
    if (images.length >= max) return;
    const image = camera.capture();
    if (!image) return;
    onChange([...images, image]);
  };

  const remove = (index: number) => {
    onChange(images.filter((_, position) => position !== index));
  };

  const clearAll = () => onChange([]);

  return (
    <div>
      <CameraFrame
        videoRef={camera.videoRef}
        active={camera.active}
        starting={camera.starting}
        error={camera.error}
        armed={false}
      />
      <div className="camera-controls">
        {!camera.active ? (
          <Button onClick={camera.start} loading={camera.starting} icon={<Camera className="h-4 w-4" />}>
            Start camera
          </Button>
        ) : (
          <>
            <Button
              onClick={take}
              disabled={busy || images.length >= max}
              icon={<Camera className="h-4 w-4" />}
            >
              Add photo ({images.length}/{max})
            </Button>
            <Button variant="secondary" onClick={camera.stop} icon={<CameraOff className="h-4 w-4" />}>
              Stop camera
            </Button>
          </>
        )}
        {images.length > 0 && (
          <Button variant="ghost" onClick={clearAll} icon={<Trash2 className="h-4 w-4" />}>
            Clear all
          </Button>
        )}
      </div>
      {camera.error && <p className="field-error mt-3">{camera.error}</p>}
      {images.length > 0 && (
        <div className="camera-thumbnails">
          {images.map((image, index) => (
            <div className="camera-thumb" key={`${image.slice(-20)}-${index}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt={`Face sample ${index + 1}`} />
              <button type="button" onClick={() => remove(index)} aria-label={`Remove photo ${index + 1}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      {images.length > 0 && images.length < 3 && (
        <p className="field-hint mt-3">Add at least {3 - images.length} more photo{3 - images.length === 1 ? "" : "s"} for reliable recognition.</p>
      )}
      {images.length > 0 && (
        <p className="camera-tip">
          <RotateCcw className="h-3.5 w-3.5" /> Capture straight-on, left angle, and right angle in even lighting.
        </p>
      )}
    </div>
  );
}
