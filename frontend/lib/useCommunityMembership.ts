"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ClientApiError } from "@/lib/api/errors";
import type { CommunityDetail } from "@square/shared";
import {
  resolveCommunityMembership,
  type CommunityMembership,
  type MembershipExploreState,
} from "./community-membership";

/**
 * Reads membership from the shared cache first. While the cached membership
 * queries are still loading, the result is "unknown" and callers must not
 * render a Join button.
 */
export function useCommunityMembership(input: {
  slug?: string | null;
  id?: string | null;
  detail?: CommunityDetail | null;
  detailRefreshing?: boolean;
  explore?: MembershipExploreState | null;
  includeMyCommunities?: boolean;
  myCommunitiesErrorIsNotMember?: boolean;
}): CommunityMembership {
  const enabled = input.includeMyCommunities !== false && Boolean(input.slug || input.id);
  const query = useQuery({
    queryKey: ["my-communities"],
    queryFn: () => api.myCommunities(),
    enabled,
  });
  const data = Array.isArray(query.data) ? query.data : undefined;
  const pending = enabled && !data && !query.isError;
  const unauthorizedNotMember = Boolean(
    input.myCommunitiesErrorIsNotMember &&
    query.isError &&
    !data &&
    query.error instanceof ClientApiError &&
    query.error.status === 401,
  );

  return resolveCommunityMembership({
    slug: input.slug,
    id: input.id,
    detail: input.detail,
    detailRefreshing: input.detailRefreshing,
    explore: input.explore,
    myCommunities: unauthorizedNotMember ? [] : data,
    myCommunitiesPending: pending,
  });
}
