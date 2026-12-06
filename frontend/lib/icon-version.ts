import type { BrandSeason } from "./brand-season";

export type IconVersionState = {
  season: BrandSeason;
  normalHash: string;
  christmasHash: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const STORAGE_KEY = "square:icon-version";

export function shouldNotifyIconChange(
  previous: IconVersionState | null,
  current: IconVersionState,
  installed: boolean,
  notifySeason: boolean,
) {
  if (!previous || !installed) return false;
  if (previous.normalHash !== current.normalHash || previous.christmasHash !== current.christmasHash) {
    return true;
  }
  return notifySeason && previous.season !== current.season;
}

export function reconcileIconVersion(
  storage: StorageLike | undefined,
  current: IconVersionState,
  installed: boolean,
  notifySeason: boolean,
) {
  if (!storage) return false;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    let previous: IconVersionState | null = null;
    if (raw) {
      try {
        previous = JSON.parse(raw) as IconVersionState;
      } catch {
        previous = null;
      }
    }
    const shouldNotify = shouldNotifyIconChange(previous, current, installed, notifySeason);
    storage.setItem(STORAGE_KEY, JSON.stringify(current));
    return shouldNotify;
  } catch {
    return false;
  }
}
