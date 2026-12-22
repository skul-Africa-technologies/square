// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { getConnectionState, isConnectionDown, setConnectionState, subscribeConnectionState } from "./connection-state";

describe("connection-state", () => {
  it("defaults to online", () => {
    expect(getConnectionState()).toBe("online");
  });

  it("notifies subscribers on change", () => {
    const seen: string[] = [];
    const unsub = subscribeConnectionState(() => seen.push(getConnectionState()));
    setConnectionState("reconnecting");
    setConnectionState("reconnecting"); // no-op duplicate
    setConnectionState("offline");
    unsub();
    setConnectionState("online");
    expect(seen).toEqual(["reconnecting", "offline"]);
  });

  it("reports down states", () => {
    setConnectionState("reconnecting");
    expect(isConnectionDown()).toBe(true);
    setConnectionState("offline");
    expect(isConnectionDown()).toBe(true);
    setConnectionState("online");
    expect(isConnectionDown()).toBe(false);
    setConnectionState("back-online");
    expect(isConnectionDown()).toBe(false);
  });
});