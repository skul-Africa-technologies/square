"use client";

import type { MentionScope } from "@square/shared";
import { MentionField } from "./MentionField";

/** One-line tagging box. All logic lives in MentionField (shared). */
export function MentionInput({
  value,
  onChange,
  scope,
  roomId,
  onSubmit,
  placeholder = "Write a message",
  disabled,
  className,
  autoFocus,
  canAll,
}: {
  value: string;
  onChange: (value: string) => void;
  scope: MentionScope;
  roomId: string;
  onSubmit: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  autoFocus?: boolean;
  canAll?: boolean;
}) {
  return (
    <MentionField
      value={value}
      onChange={onChange}
      scope={scope}
      roomId={roomId}
      onSubmit={onSubmit}
      submitOnEnter
      deleteMentionOnBackspace
      placeholder={placeholder}
      disabled={disabled}
      className={className}
      autoFocus={autoFocus}
      canAll={canAll}
      ariaLabel="Message"
      wrapperClassName="relative min-w-0 flex-1"
    />
  );
}
