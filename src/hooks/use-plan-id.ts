import { useQuery } from "@tanstack/react-query";

import { apis } from "@/apis";
import { useGlobalStore } from "@/hooks/use-global-store";
import { InsurancePlan } from "@/types/insurance_plan";
import { Policy } from "@/types/policy";

/**
 * The stored plan's first identifier is facility-specific. The policy's
 * product id matches the plan's national health (NH) identifier, scoped to
 * the facility currently open.
 */
export function usePolicyInsurancePlan(
  policy?: Pick<Policy, "productid"> | null,
): {
  plan: InsurancePlan | undefined;
  planId: string | null;
  isLoading: boolean;
  error: Error | null;
} {
  const { getStore } = useGlobalStore();
  const encounter = getStore<{ facility?: { id?: string } }>("encounter");
  const facilityId =
    getStore<string>("facilityId") || encounter?.facility?.id || undefined;
  const productId = policy?.productid?.trim() || undefined;

  const { data, isLoading, error } = useQuery({
    queryKey: ["insurancePlan", "list", productId, facilityId],
    queryFn: () =>
      apis.insurancePlan.list({
        product_id: productId,
        facility: facilityId,
      }),
    enabled: Boolean(productId),
    staleTime: 5 * 60 * 1000,
  });

  const plan = data?.results?.[0];
  return {
    plan,
    planId: plan?.id ?? null,
    isLoading,
    error: (error as Error | null) ?? null,
  };
}

export function useFocalPlanId(focalPolicy?: Policy): {
  planId: string | null;
  isLoading: boolean;
} {
  const { planId, isLoading } = usePolicyInsurancePlan(focalPolicy);
  return { planId, isLoading };
}

export function pickFocalPolicy<T extends { focal?: boolean; policy: Policy }>(
  insurances: T[] | undefined,
): Policy | undefined {
  if (!insurances || insurances.length === 0) return undefined;
  return insurances.find((i) => i.focal)?.policy ?? insurances[0]?.policy;
}
