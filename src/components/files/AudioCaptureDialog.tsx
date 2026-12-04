import { CheckIcon, HistoryIcon, MicIcon, XIcon } from "lucide-react";
import { cn, toast } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useTimer } from "@/hooks/use-timer";
import { useTranslation } from "react-i18next";
import useVoiceRecorder from "@/hooks/use-voice-recorder";

export interface AudioCaptureDialogProps {
  show: boolean;
  onHide: () => void;
  onCapture: (file: File, fileName: string) => void;
  autoRecord?: boolean;
}

// The overlay is dark in every theme, so its controls are tinted from their
// own (white) text colour and not from the surface tokens.
const onScrimButton =
  "bg-current/10 text-white hover:bg-current/20 hover:text-white";

export default function AudioCaptureDialog(props: AudioCaptureDialogProps) {
  type Status =
    | "RECORDING"
    | "WAITING_TO_RECORD"
    | "PERMISSION_DENIED"
    | "RECORDED";

  const { show, onHide, onCapture, autoRecord = false } = props;
  const [status, setStatus] = useState<Status | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const { t } = useTranslation();

  const { audioURL, resetRecording, startRecording, stopRecording } =
    useVoiceRecorder((permission: boolean) => {
      if (!permission) {
        handleStopRecording();
        resetRecording();
        setStatus("PERMISSION_DENIED");
      }
    });

  const timer = useTimer();

  const handleStartRecording = () => {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        mediaStreamRef.current = stream;
        setStatus("RECORDING");
        startRecording();
        timer.start();
      })
      .catch(() => {
        toast.error(t("audio__permission_message"));
        setStatus("PERMISSION_DENIED");
      });
  };

  const handleStopRecording = () => {
    if (status !== "RECORDING") return;
    setStatus("RECORDED");
    stopRecording();
    timer.stop();
  };

  const handleRestartRecording = () => {
    if (status !== "RECORDED") return;
    resetRecording();
    handleStartRecording();
  };

  const handleSubmit = async () => {
    const response = await fetch(audioURL);
    const blob = await response.blob();
    const fileName = `recording_${new Date()
      .toISOString()
      .replace(/./g, "_")
      .replace(/:/g, "_")}.mp3`;
    const file = new File([blob], fileName, { type: "audio/mpeg" });
    resetRecording();
    onHide();
    onCapture(file, fileName);
  };

  useEffect(() => {
    const checkMicPermission = async () => {
      try {
        const permissions = await navigator.permissions.query({
          name: "microphone" as PermissionName,
        });
        setStatus(
          permissions.state === "denied"
            ? "PERMISSION_DENIED"
            : "WAITING_TO_RECORD"
        );
      } catch {
        setStatus(null);
      }
    };

    if (show) checkMicPermission();

    return () => {
      setStatus(null);
    };
  }, [show]);

  useEffect(() => {
    if (autoRecord && show && status === "RECORDING") {
      handleStartRecording();
    }

    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
    };
  }, [autoRecord, status, show]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 bg-black/70 p-6 text-center backdrop-blur-sm transition-all",
        show ? "visible opacity-100" : "invisible opacity-0"
      )}
    >
      {status === "PERMISSION_DENIED" && (
        <div>
          <h2 className="font-bold text-white">
            {t("audio__allow_permission")}
          </h2>
          <div className="text-white/80">
            {t("audio__allow_permission_helper")}{" "}
            {/* TODO: find a better link that supports all browsers */}
            <a
              href="https://support.google.com/chrome/answer/2693767?hl=en&co=GENIE.Platform%3DAndroid"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white underline underline-offset-4"
            >
              {t("audio__allow_permission_button")}
            </a>
          </div>
        </div>
      )}
      {status === "WAITING_TO_RECORD" && (
        <div>
          <h2 className="font-bold text-white">{t("audio__record")}</h2>
          <div className="text-white/80">{t("audio__record_helper")}</div>
          <div className="mt-4" id="start-recording">
            <Button
              variant="ghost"
              type="button"
              onClick={handleStartRecording}
              className={cn(
                "aspect-square h-auto w-32 rounded-full p-0",
                onScrimButton
              )}
              aria-label={t("audio__record")}
            >
              <MicIcon className="size-14" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      {status === "RECORDING" && (
        <div>
          <h2 className="inline-flex animate-pulse items-center gap-2 font-bold text-white">
            <span
              className="size-5 rounded-full bg-destructive"
              aria-hidden="true"
            />
            {t("audio__recording")}
          </h2>
          <div className="text-white/80">
            {t("audio__recording_helper")}
            <br />
            {t("audio__recording_helper_2")}
          </div>
          <div className="mt-4">
            <Button
              variant="destructive-solid"
              type="button"
              onClick={handleStopRecording}
              id="stop-recording"
              className="aspect-square h-auto w-32 animate-pulse rounded-full p-0 text-2xl"
            >
              {timer.time}
            </Button>
          </div>
        </div>
      )}
      {status === "RECORDED" && (
        <div>
          <h2 className="font-bold text-white">{t("audio__recorded")}</h2>
          <div className="text-white/80">
            {audioURL && (
              <div className="my-4">
                <audio
                  className="m-auto max-h-full max-w-full object-contain"
                  src={audioURL}
                  controls
                  autoPlay
                />
              </div>
            )}
          </div>
          <div className="mt-4 inline-flex items-center gap-2">
            <Button
              variant="primary"
              type="button"
              onClick={handleSubmit}
              id="save-recording"
            >
              <CheckIcon aria-hidden="true" />
              {t("done")}
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={handleRestartRecording}
              className={onScrimButton}
            >
              <HistoryIcon aria-hidden="true" />
              {t("audio__start_again")}
            </Button>
          </div>
        </div>
      )}
      <Button
        variant="ghost"
        type="button"
        onClick={() => {
          handleStopRecording();
          onHide();
          resetRecording();
        }}
        className={onScrimButton}
      >
        <XIcon aria-hidden="true" />
        {t("cancel")}
      </Button>
    </div>
  );
}
