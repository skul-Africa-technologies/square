"use client";

import { forwardRef } from "react";
import type { MentionScope } from "@square/shared";
import { MentionField } from "./MentionField";

/** Multi-line tagging box. All logic lives in MentionField (shared). */
export const MentionTextarea = forwardRef<HTMLTextAreaElement, {
  value: string;
  onChange: (value: string) => void;
  scope: MentionScope;
  roomId: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  rows?: number;
  canAll?: boolean;
}>(function MentionTextarea({
  value,
  onChange,
  scope,
  roomId,
  placeholder,
  disabled,
  className,
  rows = 4,
  canAll,
}, forwardedRef) {
  return (
    <MentionField
      multiline
      rows={rows}
      controlRef={forwardedRef}
      value={value}
      onChange={onChange}
      scope={scope}
      roomId={roomId}
      placeholder={placeholder}
      disabled={disabled}
      className={className}
      canAll={canAll}
      ariaLabel="Card text"
      wrapperClassName="relative min-w-0"
    />
  );
});
