import { notFound } from "next/navigation";
import RecoveryTestClient from "./RecoveryTestClient";

export default async function RecoveryTestPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { mode } = await searchParams;
  return <RecoveryTestClient mode={mode === "render" || mode === "loop" ? mode : "once"} />;
}
