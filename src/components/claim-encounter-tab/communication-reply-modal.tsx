import {
  CornerUpRightIcon,
  FileTextIcon,
  MessageSquareReplyIcon,
  PaperclipIcon,
  SendIcon,
  TextIcon,
  XIcon,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FC, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { CommunicationRequest } from "@/types/communication";
import { EmptyState } from "@/components/ui/empty-state";
import { Encounter } from "@/types/encounter";
import { Input } from "../ui/input";
import { apis } from "@/apis";
import { createCommunicationFormSchema } from "./create-communication-schema";
import { toast } from "@/lib/utils";
import { uploadFile } from "@/lib/upload-file";
import { useGlobalStore } from "@/hooks/use-global-store";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

interface CommunicationReplyModalProps {
  communicationRequest: CommunicationRequest;
}

const CommunicationReplyModal: FC<CommunicationReplyModalProps> = ({
  communicationRequest,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const { getStore } = useGlobalStore();

  const form = useForm<z.infer<typeof createCommunicationFormSchema>>({
    resolver: zodResolver(createCommunicationFormSchema),
    defaultValues: {
      based_on: communicationRequest.id,
      payload: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "payload",
  });

  const { mutate: sendCommunication, isPending: sendIsPending } = useMutation({
    mutationFn: apis.communication.send,
    onSuccess: () => {
      form.reset();
      toast.success("Communication sent successfully");
      setIsOpen(false);
    },
  });

  const { mutate: createCommunication, isPending: createIsPending } =
    useMutation({
    mutationFn: apis.communication.create,
    onSuccess: (data) => {
      toast.success("Communication created successfully");
      sendCommunication(data.id);
      queryClient.invalidateQueries({
        queryKey: ["tasks", communicationRequest.about],
      });
    },
  });

  const isSubmitting = createIsPending || sendIsPending;

  const onSubmit = async (
    data: z.infer<typeof createCommunicationFormSchema>
  ) => {
    try {
      const updatedValues = { ...data };

      if (updatedValues.payload?.length) {
        for (let i = 0; i < updatedValues.payload.length; i++) {
          const message = updatedValues.payload[i];

          if (message.content_file && !message.content_attachment) {
            try {
              const fileUploadRequest = {
                file_type: "encounter" as const,
                file_category: "unspecified" as const,
                name: message.content_file.name,
                associating_id: getStore<Encounter>("encounter")?.id,
                original_name: message.content_file.name,
                mime_type: message.content_file.type,
              };

              const uploadResponse = await uploadFile(
                message.content_file,
                fileUploadRequest
              );

              updatedValues.payload[i].content_attachment = uploadResponse.id;

              delete updatedValues.payload[i].content_file;
            } catch (error) {
              console.error("Error uploading file:", error);
              throw new Error(
                `Failed to upload file: ${message.content_file?.name}`
              );
            }
          }
        }
      }

      createCommunication(updatedValues);
    } catch (error) {
      console.error("Error in onSubmit:", error);
    }
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (file) {
      append({
        content_string: undefined,
        content_file: file,
        content_attachment: undefined,
      });
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const currentMessage = (e.target as HTMLTextAreaElement).value.trim();

      if (currentMessage) {
        append({
          content_string: currentMessage,
          content_file: undefined,
          content_attachment: undefined,
        });

        (e.target as HTMLTextAreaElement).value = "";
      }
    }
  };

  const removeMessage = (index: number) => {
    remove(index);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <CornerUpRightIcon aria-hidden="true" />
          Reply
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Reply to Communication Request</DialogTitle>
        </DialogHeader>

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4"
        >
          <div className="flex h-72 flex-col">
            {fields.length === 0 ? (
              <EmptyState
                icon={
                  <MessageSquareReplyIcon
                    className="size-6 text-primary"
                    aria-hidden="true"
                  />
                }
                title="No messages yet."
                description="Start typing to add your reply."
              />
            ) : (
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto rounded-lg border bg-muted/50 p-3">
                {fields.map((field, index) => {
                  const message = form.watch(`payload.${index}.content_string`);
                  const file = form.watch(`payload.${index}.content_file`);

                  return (
                    <div
                      key={field.id}
                      className="flex flex-col items-end gap-2"
                    >
                      {message && (
                        <div className="flex max-w-full items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-3">
                          <TextIcon
                            className="size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 text-sm wrap-anywhere">
                            {message}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="text-destructive hover:text-destructive"
                            aria-label="Remove message"
                            onClick={() => removeMessage(index)}
                          >
                            <XIcon aria-hidden="true" />
                          </Button>
                        </div>
                      )}

                      {file && (
                        <div className="flex max-w-full items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-3">
                          <FileTextIcon
                            className="size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 text-sm wrap-anywhere">
                            {file.name}
                          </span>
                          <Badge variant="secondary" size="sm">
                            {(file.size / 1024).toFixed(1)} KB
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="text-destructive hover:text-destructive"
                            aria-label="Remove attachment"
                            onClick={() => removeMessage(index)}
                          >
                            <XIcon aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Input
              id="message"
              placeholder="Type your message..."
              className="flex-1"
              autoComplete="off"
              onKeyPress={handleKeyPress}
            />
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleFileSelect}
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.json"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Attach file"
              onClick={() => fileInputRef.current?.click()}
            >
              <PaperclipIcon aria-hidden="true" />
            </Button>
          </div>

          <DialogFooter>
            <Button
              type="submit"
              disabled={fields.length === 0 || isSubmitting}
              loading={isSubmitting}
            >
              {!isSubmitting && <SendIcon aria-hidden="true" />}
              <span>Send Reply</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CommunicationReplyModal;
