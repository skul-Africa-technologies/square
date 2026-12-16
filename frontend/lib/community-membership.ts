import type { QueryClient } from "@tanstack/react-query";
import type { Community, CommunityDetail, ExploreCommunity, Role } from "@square/shared";

export type CommunityMembership =
  | { status: "unknown" }
  | { status: "member"; role: Role }
  | { status: "not-member" };

export const UNKNOWN_MEMBERSHIP: CommunityMembership = { status: "unknown" };

export type MembershipTarget = {
  slug?: string | null;
  id?: string | null;
  community?: (Partial<Community> & { id?: string; slug?: string; name?: string; role?: Role | null; joined?: boolean }) | null;
};

export type MembershipExploreState = {
  relation?: "none" | "member";
  joined?: boolean;
  role?: Role | null;
};

/**
 * Membership is tri-state so a Join button never renders while we do not know.
 * A member value from any cache (community details, my clusters list or an
 * Explore page) wins over a stale non-member value.
 */
export function resolveCommunityMembership(input: {
  slug?: string | null;
  id?: string | null;
  detail?: CommunityDetail | null;
  myCommunities?: Community[] | null;
  explore?: MembershipExploreState | null;
  detailRefreshing?: boolean;
  myCommunitiesPending?: boolean;
}): CommunityMembership {
  const { slug, id, detail, myCommunities, explore, detailRefreshing, myCommunitiesPending } = input;
  const detailCommunity = detail?.community;

  if (detailCommunity?.role) {
    return { status: "member", role: detailCommunity.role };
  }

  const listed = Array.isArray(myCommunities)
    ? myCommunities.find((community) => (id && community.id === id) || (slug && community.slug === slug))
    : undefined;
  if (listed) {
    return { status: "member", role: listed.role ?? "member" };
  }

  if (explore?.relation === "member" || explore?.joined === true) {
    return { status: "member", role: explore.role ?? "member" };
  }

  if (detailCommunity && detailCommunity.joined === true) {
    return { status: "member", role: detailCommunity.role ?? "member" };
  }

  if (myCommunitiesPending || detailRefreshing) {
    return UNKNOWN_MEMBERSHIP;
  }

  if (detailCommunity && detailCommunity.joined === false) {
    return { status: "not-member" };
  }

  if (explore && (explore.relation === "none" || explore.joined === false)) {
    return { status: "not-member" };
  }

  if (Array.isArray(myCommunities) && (slug || id)) {
    return { status: "not-member" };
  }

  return UNKNOWN_MEMBERSHIP;
}

type ExploreInfiniteData = {
  pages: Array<{ items?: ExploreCommunity[] }>;
};

function matchesTarget(value: { id?: string; slug?: string }, target: { id?: string | null; slug?: string | null }) {
  return Boolean(
    (target.id && value.id === target.id) ||
    (target.slug && value.slug === target.slug),
  );
}

/**
 * Apply a membership change to every cached view of the cluster.
 * Returns a rollback function for optimistic mutations that fail.
 */
export function setCommunityMembership(
  queryClient: QueryClient,
  target: MembershipTarget,
  membership: CommunityMembership,
): () => void {
  if (membership.status === "unknown") return () => {};
  const slug = target.slug ?? target.community?.slug ?? null;
  const id = target.id ?? target.community?.id ?? null;
  const isMember = membership.status === "member";
  const role: Role | null = isMember ? membership.role : null;

  const previousDetail = slug ? queryClient.getQueryData<CommunityDetail>(["community", slug]) : undefined;
  const previousMy = queryClient.getQueryData<Community[]>(["my-communities"]);
  const previousCommunities = queryClient.getQueryData<Community[]>(["communities"]);
  const previousExplore = queryClient.getQueriesData({ queryKey: ["explore-communities"] });
  const previousSearch = queryClient.getQueriesData({ queryKey: ["search"] });

  if (slug && previousDetail) {
    queryClient.setQueryData<CommunityDetail>(["community", slug], {
      ...previousDetail,
      community: {
        ...previousDetail.community,
        joined: isMember,
        role,
      },
    });
  }

  const updateList = (key: readonly unknown[], current: Community[] | undefined) => {
    if (!Array.isArray(current)) return;
    if (!isMember) {
      queryClient.setQueryData<Community[]>(key, current.filter((community) => !matchesTarget(community, { id, slug })));
      return;
    }
    const index = current.findIndex((community) => matchesTarget(community, { id, slug }));
    if (index >= 0) {
      queryClient.setQueryData<Community[]>(key, current.map((community, itemIndex) =>
        itemIndex === index
          ? { ...community, joined: true, role: role ?? community.role ?? "member" }
          : community,
      ));
      return;
    }
    const source = target.community;
    if (!source || !source.id || !source.slug || !source.name) return;
    queryClient.setQueryData<Community[]>(key, [
      ...current,
      { ...source, joined: true, role: role ?? "member" } as Community,
    ]);
  };
  updateList(["my-communities"], previousMy);
  updateList(["communities"], previousCommunities);

  if (slug || id) {
    queryClient.setQueriesData({ queryKey: ["explore-communities"] }, (old) => {
      const data = old as ExploreInfiniteData | undefined;
      if (!data || !Array.isArray(data.pages)) return old;
      let changed = false;
      const pages = data.pages.map((page) => ({
        ...page,
        items: (page.items ?? []).map((item) => {
          if (!matchesTarget(item, { id, slug })) return item;
          changed = true;
          return {
            ...item,
            relation: isMember ? ("member" as const) : ("none" as const),
            joined: isMember,
            role: isMember ? (role ?? item.role ?? "member") : null,
          };
        }),
      }));
      return changed ? { ...data, pages } : old;
    });

    queryClient.setQueriesData({ queryKey: ["search"] }, (old) => {
      if (!old || typeof old !== "object") return old;
      const value = old as { pages?: Array<{ items?: unknown[] }>; items?: unknown[] };
      const updateItems = (items: unknown[]) => items.map((item) => {
        if (!item || typeof item !== "object") return item;
        const entry = item as { kind?: string; id?: string; slug?: string; joined?: boolean };
        if (entry.kind !== "community" || !matchesTarget(entry, { id, slug })) return item;
        return { ...entry, joined: isMember };
      });
      if (Array.isArray(value.pages)) {
        const pages = value.pages.map((page) => ({ ...page, items: updateItems(page.items ?? []) }));
        return { ...value, pages };
      }
      if (Array.isArray(value.items)) return { ...value, items: updateItems(value.items) };
      return old;
    });
  }

  return () => {
    if (slug && previousDetail) queryClient.setQueryData(["community", slug], previousDetail);
    if (previousMy !== undefined) queryClient.setQueryData(["my-communities"], previousMy);
    if (previousCommunities !== undefined) queryClient.setQueryData(["communities"], previousCommunities);
    for (const [key, data] of previousExplore) queryClient.setQueryData(key, data);
    for (const [key, data] of previousSearch) queryClient.setQueryData(key, data);
  };
}
