import { ChevronDownIcon, DownloadIcon, FileTextIcon } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import { Button } from "@/components/ui/button";
import { CLAIM_FILE_TEMPLATES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { FC, useState } from "react";

export const ClaimFileTemplatesPanel: FC = () => {
  const [collapsed, setCollapsed] = useState(true);

  if (CLAIM_FILE_TEMPLATES.length === 0) {
    return null;
  }

  return (
    <Card size="sm">
      <Collapsible
        open={!collapsed}
        onOpenChange={(open) => setCollapsed(!open)}
      >
        <CardHeader>
          <CardTitle>Document Templates</CardTitle>
          <CardDescription className="text-xs">
            Download, fill in and upload as supporting documents
          </CardDescription>
          <CardAction>
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={collapsed ? "Expand panel" : "Minimize panel"}
              >
                <ChevronDownIcon
                  className={cn(
                    "transition-transform",
                    collapsed && "-rotate-90",
                  )}
                />
              </Button>
            </CollapsibleTrigger>
          </CardAction>
        </CardHeader>
        <CollapsibleContent>
          <CardContent>
            <ul className="divide-y divide-border rounded-md border">
              {CLAIM_FILE_TEMPLATES.map((template) => (
                <li
                  key={template.url}
                  className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 px-3 py-2"
                >
                  <div className="flex min-w-0 flex-1 basis-40 items-start gap-2">
                    <FileTextIcon
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium wrap-anywhere">
                        {template.label}
                      </p>
                      {template.description && (
                        <p className="text-xs text-muted-foreground">
                          {template.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                  >
                    <a
                      href={template.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      download
                    >
                      <DownloadIcon />
                      Download
                    </a>
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};
