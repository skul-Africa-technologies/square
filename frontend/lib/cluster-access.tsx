"use client";

import { createContext, useContext } from "react";

export type ClusterAccess = "member" | "preview";

const ClusterAccessContext = createContext<ClusterAccess>("member");

export function ClusterAccessProvider({
  value,
  children,
}: {
  value: ClusterAccess;
  children: React.ReactNode;
}) {
  return <ClusterAccessContext.Provider value={value}>{children}</ClusterAccessContext.Provider>;
}

export function useClusterAccess(): ClusterAccess {
  return useContext(ClusterAccessContext);
}