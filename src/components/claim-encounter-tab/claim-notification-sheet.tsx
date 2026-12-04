import { FC, useState } from "react";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import { BellIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Claim } from "@/types/claim";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import TaskCard from "./task-card";
import { apis } from "@/apis";
import { useQuery } from "@tanstack/react-query";

interface ClaimNotificationSheetProps {
  claim: Claim;
}

const ClaimNotificationSheet: FC<ClaimNotificationSheetProps> = ({ claim }) => {
  const [isOpen, setIsOpen] = useState(false);

  const { data: tasks, isLoading } = useQuery({
    queryKey: ["tasks", claim.id],
    queryFn: () => apis.claim.tasks(claim.id),
    enabled: isOpen,
  });

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon-sm">
          <BellIcon aria-hidden="true" />
          <span className="sr-only">View notifications</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="right" size="md" className="overflow-hidden">
        <SheetHeader>
          <SheetTitle className="capitalize">
            {claim.use} #{claim.id.slice(0, 8)}
          </SheetTitle>
          <SheetDescription>
            {tasks?.count ?? 0} total notification(s)
          </SheetDescription>
        </SheetHeader>

        <SheetBody>
          {isLoading ? (
            <div className="flex flex-col items-center gap-1 py-12 text-center">
              <Spinner className="mb-2 size-6 text-primary" />
              <p className="text-sm font-medium">Loading notifications...</p>
              <p className="text-sm text-muted-foreground">
                Please wait while we fetch your tasks
              </p>
            </div>
          ) : !tasks?.results || tasks.results.length === 0 ? (
            <EmptyState
              className="py-12"
              icon={
                <BellIcon className="size-6 text-primary" aria-hidden="true" />
              }
              title="No notifications found"
              description="There are no tasks or notifications for this claim"
            />
          ) : (
            <div className="flex flex-col gap-3">
              {tasks.results.map((task) => (
                <TaskCard key={task.identifier} task={task} />
              ))}
            </div>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
};

export default ClaimNotificationSheet;
