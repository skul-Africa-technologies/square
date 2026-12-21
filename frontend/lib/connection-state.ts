export type ConnectionState = "online" | "reconnecting" | "offline" | "back-online";

let state: ConnectionState = "online";
const listeners = new Set<() => void>();

export function getConnectionState(): ConnectionState {
  return state;
}

export function setConnectionState(next: ConnectionState): void {
  if (state === next) return;
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeConnectionState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isConnectionDown(): boolean {
  return state === "offline" || state === "reconnecting";
}