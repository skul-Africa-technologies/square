import { Suspense } from "react";
import { ExploreView } from "@/features/communities/ExploreView";

export default function ExplorePage() {
  return (
    <Suspense fallback={null}>
      <ExploreView />
    </Suspense>
  );
}