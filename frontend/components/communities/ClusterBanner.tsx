"use client";

import { ArrowLeft, Globe } from "lucide-react";

function cloudinaryUrl(url: string, width: number) {
  if (!url.includes("/upload/")) return url;
  return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width}/`);
}

export function ClusterBanner({
  bannerUrl,
  isPreview,
  isDiscoverable,
  onBack,
}: {
  bannerUrl?: string | null;
  isPreview: boolean;
  isDiscoverable?: boolean;
  onBack?: () => void;
}) {
  if (!bannerUrl) {
    if (!isPreview) return null;
    return (
      <div className="flex h-14 items-center gap-2 px-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[rgba(11,13,11,0.55)] text-[#F5F7F2] backdrop-blur-[8px]"
        >
          <ArrowLeft className="h-[22px] w-[22px]" aria-hidden="true" />
        </button>
        <span className="inline-flex h-7 items-center rounded-full bg-[#F5F7F2] px-[14px] text-[12px] font-bold uppercase tracking-[0.04em] text-[#0B0D0B]">
          CLUSTER PREVIEW
        </span>
      </div>
    );
  }

  return (
    <div className="relative aspect-[3/1] w-full max-h-[160px] overflow-hidden" style={{ backgroundColor: "#121a16" }}>
      <img
        src={cloudinaryUrl(bannerUrl, 900)}
        srcSet={`${cloudinaryUrl(bannerUrl, 900)} 900w, ${cloudinaryUrl(bannerUrl, 1600)} 1600w`}
        sizes="(min-width: 768px) 340px, 100vw"
        alt=""
        loading="eager"
        className="h-full w-full object-cover object-center"
      />
      {isPreview && (
        <div className="absolute left-3 top-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-[rgba(11,13,11,0.55)] text-[#F5F7F2] backdrop-blur-[8px]"
          >
            <ArrowLeft className="h-[22px] w-[22px]" aria-hidden="true" />
          </button>
          <span className="inline-flex h-7 items-center rounded-full bg-[#F5F7F2] px-[14px] text-[12px] font-bold uppercase tracking-[0.04em] text-[#0B0D0B]">
            CLUSTER PREVIEW
          </span>
        </div>
      )}
    </div>
  );
}