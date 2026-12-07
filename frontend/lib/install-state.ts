export type InstallButtonState = "hidden" | "native-prompt" | "instructions";

export type InstallSignals = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
  installed: boolean;
  promptAvailable: boolean;
};

export function isAppleMobile(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1);
}

export function resolveInstallButtonState(signals: InstallSignals): InstallButtonState {
  if (
    isAppleMobile(signals.userAgent, signals.platform, signals.maxTouchPoints) ||
    signals.standalone ||
    signals.installed
  ) return "hidden";
  return signals.promptAvailable ? "native-prompt" : "instructions";
}

export function userAgentFamily(userAgent: string, platform: string, maxTouchPoints: number): string {
  if (isAppleMobile(userAgent, platform, maxTouchPoints)) return "Apple mobile";
  if (/SamsungBrowser/i.test(userAgent)) return "Samsung Internet";
  if (/Edg\//i.test(userAgent)) return "Edge";
  if (/Android/i.test(userAgent)) return "Android browser";
  if (/Firefox\//i.test(userAgent)) return "Firefox";
  if (/Chrome\//i.test(userAgent)) return "Chrome";
  return "Other";
}
