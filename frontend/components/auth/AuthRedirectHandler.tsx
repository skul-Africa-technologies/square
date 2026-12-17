"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function AuthRedirectHandler() {
  const router = useRouter();
  useEffect(() => {
    window.__squareRedirectToLogin = () => {
      router.replace("/login");
    };
    return () => {
      delete window.__squareRedirectToLogin;
    };
  }, [router]);
  return null;
}