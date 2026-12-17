"use client";

import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { isPublicAuthRoute } from "./auth-routes";

export type AuthState = "loading" | "authenticated" | "unauthenticated";

export function useAuthState(): AuthState {
  const pathname = usePathname();
  const enabled = !isPublicAuthRoute(pathname);
  const query = useQuery({
    queryKey: ["me"],
    queryFn: () => api.me(),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
  if (!enabled) return "unauthenticated";
  if (query.isLoading || query.isFetching && !query.data && !query.isError) {
    return "loading";
  }
  if (query.data) return "authenticated";
  return "unauthenticated";
}