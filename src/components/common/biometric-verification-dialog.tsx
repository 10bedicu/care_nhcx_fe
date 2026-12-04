import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FC, useEffect, useMemo, useRef, useState } from "react";
import { FingerprintIcon, ScanEyeIcon, ScanFaceIcon } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, toast } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { QRCodeSVG } from "qrcode.react";
import { Spinner } from "@/components/ui/spinner";
import { apis } from "@/apis";
import { useMutation } from "@tanstack/react-query";

type BiometricAuthMode = "FINGERPRINT" | "IRIS" | "FACE_AUTH";
type BiometricProcess = "Preauth" | "Discharge";
type DialogMode = "fingerprint" | "iris" | "face";
type CaptureStatus = "idle" | "pending" | "success" | "error";

const MAX_FACE_RETRIES = 3;
const FACE_POLL_INTERVAL_MS = 10000;

const STATUS_ICON_CLASS: Record<CaptureStatus, string> = {
  idle: "text-muted-foreground",
  pending: "text-muted-foreground",
  success: "text-primary",
  error: "text-destructive",
};

export interface BiometricVerificationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  encounterId: string;
  abhaNumber: string;
  payerId: string;
  process?: BiometricProcess;
  authMode?: BiometricAuthMode;
  claim?: string;
  onVerifySuccess?: (message: string) => void;
  onBypass?: () => void;
}

export const BiometricVerificationDialog: FC<
  BiometricVerificationDialogProps
> = ({
  open,
  onOpenChange,
  encounterId,
  abhaNumber,
  payerId,
  process = "Preauth",
  authMode = "FINGERPRINT",
  claim,
  onVerifySuccess,
  onBypass,
}) => {
  const [mode, setMode] = useState<DialogMode>(
    authMode === "FACE_AUTH"
      ? "face"
      : authMode === "IRIS"
        ? "iris"
        : "fingerprint",
  );

  const biometricAuthMode: Exclude<BiometricAuthMode, "FACE_AUTH"> =
    mode === "iris" ? "IRIS" : "FINGERPRINT";

  // Biometric (fingerprint/iris) flow state
  const [txnId, setTxnId] = useState<string | null>(null);
  const [capturedAuthData, setCapturedAuthData] = useState<string>("");

  // Face flow state
  const [faceTxnId, setFaceTxnId] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [faceError, setFaceError] = useState<string>("");
  const [faceRetryCount, setFaceRetryCount] = useState(0);

  const verifySucceededRef = useRef(false);

  const faceAuthUrl =
    window?.__CARE_PLUGIN_RUNTIME__?.meta?.care_nhcx_fe?.config?.faceAuthUrl;

  const verifyMutation = useMutation({
    mutationFn: apis.gateway.abhaBiometricAuthVerify,
    onSuccess: (data) => {
      toast.success(data.message || "Verification successful");
      onVerifySuccess?.(data.message);
      verifySucceededRef.current = true;
      onOpenChange(false);
    },
    onError: (error) => {
      const message = error.message || "Verification failed";
      setFaceError(message);
      toast.error(message);
    },
  });

  const initMutation = useMutation({
    mutationFn: apis.gateway.abhaBiometricAuthInit,
    onSuccess: (data) => {
      if (!data.txnId) {
        toast.error(data.message || "Unable to initialize biometric auth");
        return;
      }

      setTxnId(data.txnId);
      toast.success(data.message || "Biometric auth initialized");
    },
    onError: (error) => {
      toast.error(error.message || "Biometric init failed");
    },
  });

  const captureMutation = useMutation({
    mutationFn: apis.rdService.capture,
    onSuccess: (data) => {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(data, "text/xml");
      const respElement = xmlDoc.getElementsByTagName("Resp")[0];
      const errorCode = respElement?.getAttribute("errCode");

      if (errorCode !== "0") {
        const errorMessage =
          respElement?.getAttribute("errInfo") ?? "Biometric capture failed";
        toast.error(errorMessage);
        return;
      }

      setCapturedAuthData(data);
      if (!txnId) {
        toast.error("Missing transaction id for verification");
        return;
      }

      verifyMutation.mutate({
        encounter: encounterId,
        claim,
        txnId,
        authData: data,
        payerId,
        authMode: biometricAuthMode,
        process,
      });
    },
    onError: (error) => {
      toast.error(error.message || "Biometric capture failed");
    },
  });

  // Face flow mutations
  const faceNhcxInitMutation = useMutation({
    mutationFn: apis.gateway.abhaBiometricAuthInit,
  });

  const facePidMutation = useMutation({
    mutationFn: apis.abdm.abhaFaceCapturePid,
    onSuccess: (data) => {
      if (data.status === "COMPLETE" || data.status === "COMPLETED") {
        setIsPolling(false);

        const rdPidData = data.rd_pid_data;
        if (!rdPidData) {
          const message = "Face capture completed but no PID data was returned";
          setFaceError(message);
          toast.error(message);
          return;
        }

        faceNhcxInitMutation.mutate(
          { abhaNumber, payerId, process, authMode: "FACE_AUTH" },
          {
            onSuccess: (initData) => {
              if (!initData.txnId) {
                const message =
                  initData.message || "Unable to initialize biometric auth";
                setFaceError(message);
                toast.error(message);
                return;
              }

              verifyMutation.mutate({
                encounter: encounterId,
                claim,
                txnId: initData.txnId,
                authData: rdPidData,
                payerId,
                authMode: "FACE_AUTH",
                process,
              });
            },
            onError: (error) => {
              const message = error.message || "Biometric init failed";
              setFaceError(message);
              toast.error(message);
            },
          },
        );
      } else if (data.status === "FAILED") {
        setIsPolling(false);
        const message = data.detail || "Face capture failed";
        setFaceError(message);
        toast.error(message);
      }
      // PENDING / VERIFIED -> keep polling
    },
    onError: (error) => {
      setIsPolling(false);
      const message = error.message || "Error capturing face PID";
      setFaceError(message);
      toast.error(message);
    },
  });

  const faceInitMutation = useMutation({
    mutationFn: apis.abdm.abhaFaceAuthInit,
    onSuccess: (data) => {
      if (!data.transaction_id) {
        const message =
          data.detail || "Unable to initialize face authentication";
        setFaceError(message);
        toast.error(message);
        return;
      }

      setFaceTxnId(data.transaction_id);
      setFaceError("");
      setIsPolling(true);
    },
    onError: (error) => {
      const message = error.message || "Failed to initiate face authentication";
      setFaceError(message);
      toast.error(message);
    },
  });

  const resetAll = () => {
    setTxnId(null);
    setCapturedAuthData("");
    setFaceTxnId(null);
    setIsPolling(false);
    setFaceError("");
    setFaceRetryCount(0);
    initMutation.reset();
    captureMutation.reset();
    verifyMutation.reset();
    faceInitMutation.reset();
    facePidMutation.reset();
    faceNhcxInitMutation.reset();
  };

  useEffect(() => {
    if (!open) {
      verifySucceededRef.current = false;
      resetAll();
      return;
    }

    if (mode !== "face" && abhaNumber && payerId && !txnId) {
      initMutation.mutate({
        abhaNumber,
        payerId,
        process,
        authMode: biometricAuthMode,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, abhaNumber, payerId, process]);

  // Poll capturePID while face auth is awaiting the ABHA app scan
  useEffect(() => {
    if (!isPolling || !faceTxnId) {
      return;
    }

    const interval = setInterval(() => {
      facePidMutation.mutate({ transaction_id: faceTxnId });
    }, FACE_POLL_INTERVAL_MS);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPolling, faceTxnId]);

  const biometricStatus = useMemo(() => {
    if (captureMutation.isPending || verifyMutation.isPending) {
      return "pending";
    }

    if (verifyMutation.isSuccess) {
      return "success";
    }

    if (captureMutation.isError || verifyMutation.isError) {
      return "error";
    }

    if (capturedAuthData) {
      return "success";
    }

    return "idle";
  }, [
    captureMutation.isError,
    captureMutation.isPending,
    capturedAuthData,
    verifyMutation.isError,
    verifyMutation.isPending,
    verifyMutation.isSuccess,
  ]);

  const faceStatus = useMemo(() => {
    if (
      faceNhcxInitMutation.isPending ||
      verifyMutation.isPending ||
      facePidMutation.isPending
    ) {
      return "pending";
    }

    if (verifyMutation.isSuccess) {
      return "success";
    }

    if (faceError) {
      return "error";
    }

    if (isPolling) {
      return "pending";
    }

    return "idle";
  }, [
    faceError,
    faceNhcxInitMutation.isPending,
    facePidMutation.isPending,
    isPolling,
    verifyMutation.isPending,
    verifyMutation.isSuccess,
  ]);

  const isFaceVerifying =
    faceNhcxInitMutation.isPending || verifyMutation.isPending;

  const showFaceInitButton =
    !isPolling &&
    !isFaceVerifying &&
    (!faceInitMutation.isSuccess ||
      (faceRetryCount < MAX_FACE_RETRIES && !!faceError));

  const handleFaceInit = () => {
    setFaceRetryCount((count) => count + 1);
    setFaceError("");
    setFaceTxnId(null);
    setIsPolling(false);
    faceInitMutation.reset();
    facePidMutation.reset();
    faceNhcxInitMutation.reset();
    verifyMutation.reset();
    faceInitMutation.mutate();
  };

  const handleModeChange = (nextMode: DialogMode) => {
    if (nextMode === mode || verifyMutation.isPending) {
      return;
    }
    resetAll();
    setMode(nextMode);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !verifySucceededRef.current) {
      return;
    }
    onOpenChange(nextOpen);
  };

  const BiometricIcon = mode === "iris" ? ScanEyeIcon : FingerprintIcon;

  const biometricPanel = (
    <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed p-6">
      <div className="flex size-24 items-center justify-center rounded-full bg-muted">
        <BiometricIcon
          className={cn("size-10", STATUS_ICON_CLASS[biometricStatus])}
          aria-hidden="true"
        />
      </div>

      <div className="flex flex-col gap-1 text-center empty:hidden">
        {initMutation.isPending && (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Spinner className="shrink-0" />
            Initializing biometric session...
          </p>
        )}
        {initMutation.isSuccess && !!txnId && (
          <p className="text-sm text-muted-foreground">
            {mode === "iris"
              ? "Ready to scan iris."
              : "Ready to scan fingerprint."}
          </p>
        )}
        {verifyMutation.isPending && (
          <p className="text-sm text-muted-foreground">
            Verifying biometric data...
          </p>
        )}
        {verifyMutation.isSuccess && (
          <p className="text-sm text-primary">
            Biometric verification completed.
          </p>
        )}
        {(initMutation.isError || captureMutation.isError) && (
          <p className="text-sm text-destructive">
            Please retry biometric verification.
          </p>
        )}
      </div>
    </div>
  );

  const facePanel = (
    <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed p-6">
      {faceInitMutation.isSuccess && faceTxnId && !faceError ? (
        <>
          {faceAuthUrl ? (
            // The margin keeps a light quiet zone around the code, which it
            // needs to scan on a dark theme.
            <QRCodeSVG
              value={`${faceAuthUrl}?txnId=${faceTxnId}`}
              marginSize={4}
              className="size-56 rounded-lg"
            />
          ) : (
            <div className="rounded-md bg-muted p-4 text-center text-xs text-muted-foreground">
              Face auth URL is not configured. Transaction ID:
              <span className="mt-1 block font-mono break-all text-foreground">
                {faceTxnId}
              </span>
            </div>
          )}
          <p className="flex items-center justify-center gap-2 text-center text-sm text-muted-foreground">
            {isFaceVerifying && <Spinner className="shrink-0" />}
            {isFaceVerifying
              ? "Verifying face data..."
              : "Scan this QR with the ABHA app and complete face capture."}
          </p>
        </>
      ) : (
        <div className="flex size-24 items-center justify-center rounded-full bg-muted">
          <ScanFaceIcon
            className={cn("size-10", STATUS_ICON_CLASS[faceStatus])}
            aria-hidden="true"
          />
        </div>
      )}

      <div className="flex flex-col gap-1 text-center empty:hidden">
        {faceInitMutation.isPending && (
          <p className="text-sm text-muted-foreground">
            Initializing face authentication...
          </p>
        )}
        {verifyMutation.isSuccess && (
          <p className="text-sm text-primary">Face verification completed.</p>
        )}
        {faceError && <p className="text-sm text-destructive">{faceError}</p>}
      </div>
    </div>
  );

  const primaryAction =
    mode !== "face" ? (
      <Button
        type="button"
        onClick={() => {
          captureMutation.mutate(biometricAuthMode);
        }}
        loading={captureMutation.isPending || verifyMutation.isPending}
        disabled={!txnId || initMutation.isPending}
      >
        {mode === "iris" ? "Scan Iris" : "Scan Fingerprint"}
      </Button>
    ) : showFaceInitButton ? (
      <Button
        type="button"
        onClick={handleFaceInit}
        loading={faceInitMutation.isPending}
      >
        {faceRetryCount === 0
          ? "Initiate Face Authentication"
          : "Retry Face Authentication"}
      </Button>
    ) : null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto sm:max-w-md"
        showCloseButton={false}
        onPointerDownOutside={(e) => {
          if (!verifySucceededRef.current) {
            e.preventDefault();
          }
        }}
        onEscapeKeyDown={(e) => {
          if (!verifySucceededRef.current) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader className="pr-0">
          <DialogTitle>Consent Verification</DialogTitle>
          <DialogDescription>
            Verify the patient&apos;s consent using a fingerprint scan, iris
            scan or ABHA face authentication.
          </DialogDescription>
        </DialogHeader>

        {/* Manual activation: switching mode starts a gateway session, so it
            must take a click / Enter, as it did with the buttons it replaces. */}
        <Tabs
          value={mode}
          onValueChange={(value) => handleModeChange(value as DialogMode)}
          activationMode="manual"
          className="gap-4"
        >
          <TabsList className="w-full">
            <TabsTrigger
              value="fingerprint"
              disabled={verifyMutation.isPending}
            >
              <FingerprintIcon aria-hidden="true" />
              Fingerprint
            </TabsTrigger>
            <TabsTrigger value="iris" disabled={verifyMutation.isPending}>
              <ScanEyeIcon aria-hidden="true" />
              Iris
            </TabsTrigger>
            <TabsTrigger value="face" disabled={verifyMutation.isPending}>
              <ScanFaceIcon aria-hidden="true" />
              Face
            </TabsTrigger>
          </TabsList>

          <TabsContent value="fingerprint">{biometricPanel}</TabsContent>
          <TabsContent value="iris">{biometricPanel}</TabsContent>
          <TabsContent value="face">{facePanel}</TabsContent>
        </Tabs>

        {(onBypass || primaryAction) && (
          <DialogFooter>
            {onBypass && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  verifySucceededRef.current = true;
                  onBypass();
                }}
              >
                Skip Verification
              </Button>
            )}
            {primaryAction}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BiometricVerificationDialog;
