"use client";

import { BadgeCheck, Cake } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { FIRST_RANK, formatUsername, getRank } from "@square/shared";
import { RobotAvatar } from "@/components/ui/redesign";
import { Menu } from "@/components/ui/dropdown";
import { Username } from "@/components/ui/Username";

export interface ProfileTilePerson {
  id: string;
  username: string;
  rank?: string | null;
  avatar?: { id: string; url?: string };
  verifiedStudent?: boolean;
}

export function ProfileTile({
  person,
  birthday = false,
  canMessage = true,
  onMessage,
  onDismiss,
}: {
  person: ProfileTilePerson;
  birthday?: boolean;
  canMessage?: boolean;
  onMessage: () => void;
  onDismiss: () => void;
}) {
  const rank = getRank(person.rank ?? "") ?? getRank(FIRST_RANK)!;
  const name = formatUsername(person.username);

  return (
    <div role="listitem" className="profile-tile" data-profile-id={person.id}>
      <Menu
        ariaLabel={`${name} profile actions`}
        minWidth={168}
        items={[
          {
            id: "message",
            label: "Message",
            disabled: !canMessage,
            onSelect: onMessage,
          },
          {
            id: "dismiss",
            label: "Dismiss",
            destructive: true,
            onSelect: onDismiss,
          },
        ]}
        trigger={({ ref, onClick, onKeyDown, open, controls, hasPopup }) => (
          <button
            ref={ref}
            type="button"
            className="profile-tile-trigger"
            onClick={onClick}
            onKeyDown={onKeyDown}
            aria-label={`Open ${name}'s profile actions`}
            aria-haspopup={hasPopup}
            aria-expanded={open}
            aria-controls={controls}
            style={{ "--profile-rank-color": rank.color } as CSSProperties}
          >
            <span className="profile-tile-avatar">
              <RobotAvatar
                id={person.id}
                avatar={person.avatar}
                size={52}
                surfaceColor={`color-mix(in srgb, ${rank.color} 12%, #121a16)`}
              />
              {(birthday || person.verifiedStudent) && (
                <span
                  className="profile-tile-badge"
                  aria-label={birthday ? "Birthday today" : "Verified student"}
                  title={birthday ? "Birthday today" : "Verified student"}
                >
                  {birthday ? <Cake size={13} aria-hidden="true" /> : <BadgeCheck size={14} aria-hidden="true" />}
                </span>
              )}
            </span>
            <span className="profile-tile-username">
              <Username username={person.username} rank={rank.key} size={12} />
            </span>
          </button>
        )}
      />
    </div>
  );
}

export function ProfileTileRow({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`profile-tile-row${className ? ` ${className}` : ""}`} role="list" style={style}>
      {children}
    </div>
  );
}
