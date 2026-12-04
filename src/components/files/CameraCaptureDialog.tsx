import {
  CheckIcon,
  RotateCcwIcon,
  SwitchCameraIcon,
  XIcon,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";

import { Button } from "@/components/ui/button";
import Webcam from "react-webcam";
import { t } from "i18next";
import { toast } from "@/lib/utils";
import useBreakpoints from "@/hooks/use-breakpoints";

export interface CameraCaptureDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCapture: (file: File, fileName: string) => void;
  onResetCapture: () => void;
  setPreview?: (isPreview: boolean) => void;
}

export default function CameraCaptureDialog(props: CameraCaptureDialogProps) {
  const { open, onOpenChange, onCapture, onResetCapture, setPreview } = props;
  const isLaptopScreen = useBreakpoints({ lg: true, default: false });

  const [cameraFacingMode, setCameraFacingMode] = useState(
    isLaptopScreen ? "user" : "environment"
  );
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const webRef = useRef<ComponentRef<typeof Webcam>>(null);

  const videoConstraints = {
    width: { ideal: 4096 },
    height: { ideal: 2160 },
    facingMode: cameraFacingMode,
  };

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: cameraFacingMode } })
      .then((mediaStream) => {
        stream = mediaStream;
      })
      .catch(() => {
        toast.warning(t("camera_permission_denied"));
        onOpenChange(false);
      });

    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
      }
    };
  }, [open, cameraFacingMode, onOpenChange]);

  const handleSwitchCamera = useCallback(async () => {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter(
      (device) => device.kind === "videoinput"
    );
    const backCamera = videoInputs.some((device) =>
      device.label.toLowerCase().includes("back")
    );
    if (!isLaptopScreen && backCamera) {
      setCameraFacingMode((prevMode) =>
        prevMode === "environment" ? "user" : "environment"
      );
    } else {
      toast.warning(t("switch_camera_is_not_available"));
    }
  }, [isLaptopScreen]);

  const captureImage = () => {
    const webcam = webRef.current;
    if (!webcam) return;

    setPreviewImage(webcam.getScreenshot());
    const canvas = webcam.getCanvas();
    canvas?.toBlob((blob) => {
      if (!blob) return;
      const extension = blob.type.split("/").pop();
      const myFile = new File([blob], `capture.${extension}`, {
        type: blob.type,
      });
      onCapture(myFile, `capture.${extension}`);
    });
  };

  const handleClose = () => {
    setPreviewImage(null);
    onResetCapture();
    onOpenChange(false);
    // Below `lg`, closing has never reset the preview flag; kept as it was.
    if (isLaptopScreen) setPreview?.(false);
  };

  const closeLabel = isLaptopScreen
    ? `${t("close")} ${t("camera")}`
    : t("close");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-dvh w-full p-0">
        <SheetTitle className="sr-only">{t("camera")}</SheetTitle>
        <div className="relative h-full">
          {!previewImage ? (
            <div className="h-full">
              <Webcam
                className="h-full w-full object-cover"
                forceScreenshotSourceSize
                screenshotQuality={1}
                audio={false}
                screenshotFormat="image/jpeg"
                ref={webRef}
                videoConstraints={{
                  ...videoConstraints,
                  facingMode: cameraFacingMode,
                }}
              />

              <div className="absolute inset-x-0 bottom-0 mb-4 flex h-20 items-center justify-center">
                <div className="flex items-center justify-between gap-8">
                  {!isLaptopScreen && (
                    <Button
                      variant="secondary"
                      size="icon-xl"
                      onClick={handleSwitchCamera}
                      className="rounded-full"
                      aria-label={t("switch")}
                    >
                      <SwitchCameraIcon aria-hidden="true" />
                    </Button>
                  )}

                  <Button
                    variant="secondary"
                    onClick={() => {
                      captureImage();
                      setPreview?.(true);
                    }}
                    className="size-18 rounded-full p-0"
                    aria-label={t("capture")}
                  >
                    <span
                      className="size-16 rounded-full border-2 border-foreground"
                      aria-hidden="true"
                    />
                  </Button>

                  <Button
                    variant="secondary"
                    size="icon-xl"
                    onClick={handleClose}
                    className="rounded-full"
                    aria-label={closeLabel}
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative h-full">
              <img
                className="h-full w-full object-contain"
                src={previewImage}
                alt="Camera preview"
              />

              <div className="absolute inset-x-0 bottom-0 mb-4 flex h-20 items-center justify-center">
                <div className="flex items-center justify-between gap-8">
                  <Button
                    variant="secondary"
                    size="icon-xl"
                    onClick={() => {
                      setPreviewImage(null);
                      onResetCapture();
                      setPreview?.(false);
                    }}
                    className="rounded-full"
                    aria-label={t("retake")}
                  >
                    <RotateCcwIcon aria-hidden="true" />
                  </Button>

                  <Button
                    variant="primary"
                    onClick={() => {
                      setPreviewImage(null);
                      onOpenChange(false);
                      setPreview?.(false);
                    }}
                    className="size-18 rounded-full p-0"
                    aria-label={t("submit")}
                  >
                    <CheckIcon className="size-7" aria-hidden="true" />
                  </Button>

                  <Button
                    variant="secondary"
                    size="icon-xl"
                    onClick={handleClose}
                    className="rounded-full"
                    aria-label={closeLabel}
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
