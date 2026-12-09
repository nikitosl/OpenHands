import { useQuery } from "@tanstack/react-query";

export interface ServiceAccount {
  id: string;
  name: string;
  is_disabled: boolean;
}

export function useServiceAccountRunAsEnabled(): boolean {
  return false;
}

export function useServiceAccounts() {
  return useQuery<ServiceAccount[]>({
    queryKey: ["local-service-accounts"],
    queryFn: async () => [],
    enabled: false,
  });
}
