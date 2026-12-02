import React, { type CSSProperties } from "react";
import { FIRST_RANK, getRank, toDisplayUsername } from "@square/shared";

type UsernameUser = { username: string; rank?: string | null };

export function Username({
  user,
  username,
  rank,
  size = 14,
  variant = "default",
}: {
  user?: UsernameUser;
  username?: string;
  rank?: string | null;
  size?: number;
  variant?: "default" | "compact";
}) {
  const value = username ?? user?.username ?? "";
  const rankKey = rank ?? user?.rank;
  const definition = getRank(rankKey ?? "") ?? getRank(FIRST_RANK)!;
  const infinity = definition.key === "infinity";

  return (
    <span
      className={`font-rank rank-username${infinity ? " rank-username-infinity" : ""}${infinity && size >= 20 ? " rank-glow" : ""}${variant === "compact" ? " rank-username-compact" : ""}`}
      data-rank={definition.key}
      style={{
        color: definition.textColor,
        ...(infinity ? { backgroundImage: definition.gradient } : {}),
        "--username-scaled-size": `${size * 1.12}px`,
      } as CSSProperties}
    >
      {toDisplayUsername(value)}
    </span>
  );
}
