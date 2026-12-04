import { Building2Icon, KeyRoundIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { apis } from "@/apis";
import { HostMenuItem } from "@/components/common/host-menu-item";
import { NhcxScope } from "@/components/nhcx-scope";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { formatDate } from "@/lib/utils";
import { Facility } from "@/types/facility";

interface ManageProviderProps {
  facility: Facility;
}

export default function ManageProvider({ facility }: ManageProviderProps) {
  const [isOpen, setIsOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: provider, isLoading: isProviderLoading } = useQuery({
    queryKey: ["provider", facility.id],
    queryFn: () => apis.provider.get(facility.id),
    enabled: !!facility.id,
  });

  const { data: healthFacility, isLoading: isHealthFacilityLoading } = useQuery(
    {
      queryKey: ["healthFacility", facility.id],
      queryFn: () => apis.healthFacility.get(facility.id),
      enabled: !!facility.id,
    },
  );

  const createProviderMutation = useMutation({
    mutationFn: () => apis.provider.create({ facility: facility.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["provider", facility.id] });
    },
  });

  const updateProviderMutation = useMutation({
    mutationFn: () =>
      apis.provider.update(facility.id, { regenerate_keys: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["provider", facility.id] });
    },
  });

  const isLoading = isProviderLoading || isHealthFacilityLoading;

  return (
    <NhcxScope>
      {/* A row in the host's "Configurations" menu. */}
      <HostMenuItem
        onClick={() => setIsOpen(true)}
        disabled={isOpen || !healthFacility}
        loading={isLoading}
      >
        {!isLoading &&
          (provider ? (
            <SettingsIcon className="text-muted-foreground" aria-hidden="true" />
          ) : (
            <PlusIcon className="text-muted-foreground" aria-hidden="true" />
          ))}
        {provider ? "Manage Provider" : "Create Provider"}
      </HostMenuItem>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Provider Management</DialogTitle>
            <DialogDescription>
              Manage your healthcare provider registration and credentials
            </DialogDescription>
          </DialogHeader>

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Spinner className="size-5 text-primary" />
              <span>Loading provider information...</span>
            </div>
          ) : provider ? (
            <>
              <div className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold">Provider Registered</h3>
                <dl className="grid gap-3 rounded-lg border bg-muted/50 p-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      Participant Code
                    </dt>
                    <dd className="font-mono text-sm font-medium wrap-anywhere">
                      {provider.participant_code}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      Registered On
                    </dt>
                    <dd className="text-sm font-medium">
                      {formatDate(provider.created_date)}
                    </dd>
                  </div>
                </dl>
              </div>
              <DialogFooter>
                <Button
                  onClick={() => updateProviderMutation.mutate()}
                  loading={updateProviderMutation.isPending}
                >
                  {!updateProviderMutation.isPending && (
                    <KeyRoundIcon aria-hidden="true" />
                  )}
                  Regenerate Keys
                </Button>
              </DialogFooter>
            </>
          ) : (
            <EmptyState
              icon={<Building2Icon className="size-6 text-primary" />}
              title="No Provider Registered"
              description="Create a provider registration to start processing insurance claims"
              action={
                <Button
                  onClick={() => createProviderMutation.mutate()}
                  loading={createProviderMutation.isPending}
                >
                  {!createProviderMutation.isPending && (
                    <PlusIcon aria-hidden="true" />
                  )}
                  Create Provider
                </Button>
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </NhcxScope>
  );
}
