import { ClusterAccessProvider } from "@/lib/cluster-access";
import { CommunityAssetView } from "@/features/communities/CommunityAssetView";

export default async function PreviewAssetPage({ params }: { params: Promise<{ slug: string; asset: string }> }) {
  const { slug, asset } = await params;
  return (
    <ClusterAccessProvider value="preview">
      <CommunityAssetView community={slug} asset={asset} />
    </ClusterAccessProvider>
  );
}