import { getRank, type RankKey } from "./ranks";
import { GENERATED_AVATAR_ENTRIES } from "./avatarCatalog.generated";

export type AvatarCategory = "Bots" | "Companions" | "Exclusive" | "Guardians" | "Heroes" | "New" | "Visors";
export type AvatarTier = "free" | "exclusive";

export interface AvatarDefinition {
  readonly id: string;
  readonly name: string;
  readonly category: AvatarCategory;
  readonly tier: AvatarTier;
  readonly rankRequired?: RankKey;
  readonly imagePath?: string;
  readonly bg?: string;
  readonly spec?: string;
}

interface AvatarSource {
  readonly file: string;
}

type FreeSeed = readonly [
  id: string,
  name: string,
  category: Exclude<AvatarCategory, "Exclusive">,
  file: string,
];

const FREE_AVATAR_SEEDS = [
  ["guardians/neon-spiky-01", "Neon Spiky Guardian", "Guardians", "avatar_01.png"],
  ["bots/smiling-headphones-02", "Smiling Headphone Bot", "Bots", "avatar_02.png"],
  ["heroes/lime-hooded-hacker-03", "Lime Hooded Hacker", "Heroes", "avatar_03.png"],
  ["guardians/antenna-sentinel-04", "Antenna Sentinel", "Guardians", "avatar_04.png"],
  ["companions/heart-eyes-05", "Heart Eyes Companion", "Companions", "avatar_05.png"],
  ["heroes/braided-cyber-06", "Braided Cyber Hero", "Heroes", "avatar_06.png"],
  ["guardians/blue-hooded-07", "Blue Hooded Sentinel", "Guardians", "avatar_07.png"],
  ["bots/blue-equalizer-08", "Blue Equalizer Bot", "Bots", "avatar_08.png"],
  ["companions/heart-orb-09", "Heart Orb Companion", "Companions", "avatar_09.png"],
  ["visors/pixel-visor-10", "Pixel Visor Bot", "Visors", "avatar_10.png"],
  ["companions/braided-heart-11", "Braided Heart Companion", "Companions", "avatar_11.png"],
  ["guardians/blue-braided-12", "Blue Braided Sentinel", "Guardians", "avatar_12.png"],
  ["visors/pixel-cat-13", "Pixel Cat Visor", "Visors", "avatar_13.png"],
  ["bots/lime-signal-14", "Lime Signal Bot", "Bots", "avatar_14.png"],
  ["visors/lime-visor-15", "Lime Visor Bot", "Visors", "avatar_15.png"],
  ["companions/crown-16", "Crown Companion", "Companions", "avatar_16.png"],
  ["heroes/blue-console-17", "Blue Console Engineer", "Heroes", "avatar_17.png"],
  ["companions/sleepy-music-18", "Sleepy Music Bot", "Companions", "avatar_18.png"],
  ["heroes/braided-neon-19", "Braided Neon Hero", "Heroes", "avatar_19.png"],
  ["visors/blue-sentinel-20", "Blue Visor Sentinel", "Visors", "avatar_20.png"],
  ["bots/hello-board-21", "Hello Board Bot", "Bots", "avatar_21.webp"],
  ["companions/cat-buddy-22", "Cat Buddy", "Companions", "avatar_22.webp"],
  ["bots/glitch-visor-23", "Glitch Visor Bot", "Bots", "avatar_23.webp"],
  ["bots/blue-music-24", "Blue Music Bot", "Bots", "avatar_24.webp"],
  ["bots/electric-orb-25", "Electric Orb Bot", "Bots", "avatar_25.webp"],
  ["companions/cyber-cat-26", "Cyber Cat Buddy", "Companions", "avatar_26.webp"],
  ["bots/lime-dj-27", "Lime DJ Bot", "Bots", "avatar_27.webp"],
  ["bots/blue-question-28", "Blue Question Bot", "Bots", "avatar_28.webp"],
  ["companions/sprout-29", "Sprout Bot", "Companions", "avatar_29.webp"],
  ["guardians/blue-sentinel-30", "Blue Sentinel", "Guardians", "avatar_30.webp"],
] as const satisfies readonly FreeSeed[];

const EXCLUSIVE_SEEDS = [
  ["exclusive/neon-green-01", "Neon Green Vanguard", "01_square_exclusive_neon_green.webp", "byte"],
  ["exclusive/electric-blue-02", "Electric Blue Vanguard", "02_square_exclusive_electric_blue.webp", "byte"],
  ["exclusive/neon-green-03", "Neon Green Phantom", "03_square_exclusive_neon_green.webp", "pixel"],
  ["exclusive/electric-blue-04", "Electric Blue Phantom", "04_square_exclusive_electric_blue.webp", "pixel"],
  ["exclusive/neon-green-05", "Neon Green Striker", "05_square_exclusive_neon_green.webp", "pioneer"],
  ["exclusive/electric-blue-06", "Electric Blue Striker", "06_square_exclusive_electric_blue.webp", "pioneer"],
  ["exclusive/neon-green-07", "Neon Green Warden", "07_square_exclusive_neon_green.webp", "sentinel"],
  ["exclusive/electric-blue-08", "Electric Blue Warden", "08_square_exclusive_electric_blue.webp", "sentinel"],
  ["exclusive/neon-green-09", "Neon Green Sentinel", "09_square_exclusive_neon_green.webp", "validator"],
  ["exclusive/electric-blue-10", "Electric Blue Sentinel", "10_square_exclusive_electric_blue.webp", "validator"],
  ["exclusive/neon-green-11", "Neon Green Specter", "11_square_exclusive_neon_green.webp", "protocol"],
  ["exclusive/electric-blue-12", "Electric Blue Specter", "12_square_exclusive_electric_blue.webp", "protocol"],
  ["exclusive/neon-green-13", "Neon Green Overlord", "13_square_exclusive_neon_green.webp", "nexus"],
  ["exclusive/electric-blue-14", "Electric Blue Overlord", "14_square_exclusive_electric_blue.webp", "nexus"],
  ["exclusive/neon-green-15", "Neon Green Sovereign", "15_square_exclusive_neon_green.webp", "overclock"],
  ["exclusive/electric-blue-16", "Electric Blue Sovereign", "16_square_exclusive_electric_blue.webp", "overclock"],
  ["exclusive/neon-green-17", "Neon Green Quantum", "17_square_exclusive_neon_green.webp", "quantum"],
  ["exclusive/electric-blue-18", "Electric Blue Quantum", "18_square_exclusive_electric_blue.webp", "quantum"],
  ["exclusive/neon-green-19", "Neon Green Crown", "19_square_exclusive_neon_green.webp", "sovereign"],
  ["exclusive/electric-blue-20", "Electric Blue Crown", "20_square_exclusive_electric_blue.webp", "infinity"],
] as const satisfies readonly (readonly [string, string, string, RankKey])[];

const CORE_AVATARS: readonly AvatarDefinition[] = [
  ...FREE_AVATAR_SEEDS.map(([id, name, category]) => ({
    id,
    name,
    category,
    tier: "free" as const,
  })),
  ...EXCLUSIVE_SEEDS.map(([id, name, , rankRequired]) => ({
    id,
    name,
    category: "Exclusive" as const,
    tier: "exclusive" as const,
    rankRequired,
  })),
] as const satisfies readonly AvatarDefinition[];

const GENERATED_AVATARS: readonly AvatarDefinition[] = GENERATED_AVATAR_ENTRIES.map((entry) => ({
  id: `${entry.folder}/${entry.file.replace(/\.[^.]+$/, "")}`,
  name: entry.name,
  category: (entry.unlockRank ? "Exclusive" : "New") as AvatarCategory,
  tier: (entry.unlockRank ? "exclusive" : "free") as AvatarTier,
  rankRequired: entry.unlockRank ? (entry.unlockRank as RankKey) : undefined,
  imagePath: `/avatars/${entry.folder}/${entry.file}`,
  bg: entry.bg,
  spec: entry.spec,
}));

export const AVATARS: readonly AvatarDefinition[] = [
  ...CORE_AVATARS,
  ...GENERATED_AVATARS,
] as const satisfies readonly AvatarDefinition[];

export const AVATAR_SOURCE_FILES: Readonly<Record<string, AvatarSource>> = Object.fromEntries([
  ...FREE_AVATAR_SEEDS.map(([id, , , file]) => [id, { file }]),
  ...EXCLUSIVE_SEEDS.map(([id, , file]) => [id, { file }]),
]);

export const AVATAR_CATEGORIES: readonly AvatarCategory[] = [
  "Bots",
  "Companions",
  "Exclusive",
  "Guardians",
  "Heroes",
  "New",
  "Visors",
];

export type AvatarId = (typeof AVATARS)[number]["id"];

const avatarById = new Map(AVATARS.map((avatar) => [avatar.id, avatar]));
const rankPositions = new Map(
  (["nobis", "node", "byte", "pixel", "pioneer", "sentinel", "validator", "protocol", "nexus", "overclock", "quantum", "sovereign", "infinity"] as const)
    .map((key) => [key, getRank(key)!.position])
);

export function getAvatar(id: string): AvatarDefinition | undefined {
  return avatarById.get(id);
}

export function isAvatarUnlocked(id: string, rankKey: string): boolean {
  const avatar = getAvatar(id);
  if (!avatar || !avatar.rankRequired) return Boolean(avatar);
  const currentPosition = rankPositions.get(rankKey as RankKey) ?? 1;
  return currentPosition >= (rankPositions.get(avatar.rankRequired) ?? Number.MAX_SAFE_INTEGER);
}
