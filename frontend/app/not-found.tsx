import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-6 py-10">
      <div className="w-full max-w-[360px] text-center">
        <div className="mb-4 flex justify-center">
          <Logo size={40} variant="normal" alt="" />
        </div>
        <h1 className="font-heading text-[22px] font-semibold text-[#F5F7F2]">This page doesn&apos;t exist</h1>
        <p className="mt-2 text-[14px] text-[#7f8c85]">The page you are looking for is not here.</p>
        <Link
          href="/home"
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-[10px] bg-[#38c0ff] text-[14px] font-semibold text-[#0B0D0B] hover:bg-[#2ab0ef]"
        >
          Go to Home
        </Link>
      </div>
    </div>
  );
}