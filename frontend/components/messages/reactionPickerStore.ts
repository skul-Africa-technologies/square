"use client";

import { useSyncExternalStore } from "react";

type State = { messageId: string | null };

let state: State = { messageId: null };
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function openReactionPicker(messageId: string): void {
  if (state.messageId === messageId) return;
  state = { messageId };
  emit();
}

export function closeReactionPicker(): void {
  if (state.messageId === null) return;
  state = { messageId: null };
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getState(): State {
  return state;
}

/** Single source of truth for which message's reaction picker is open. */
export function useReactionPicker(): State {
  return useSyncExternalStore(subscribe, getState, getState);
}