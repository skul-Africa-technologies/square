export interface GeneratedAvatarEntry {
  readonly key: string;
  readonly name: string;
  readonly spec: string;
  readonly dominantColors: readonly string[];
  readonly folder: string;
  readonly file: string;
  readonly unlockRank: string | null;
  readonly bg?: string;
}

export const GENERATED_AVATAR_ENTRIES: readonly GeneratedAvatarEntry[] = [
  { key: "new/01_Crimson_Rogue", name: "Crimson Rogue", spec: "Crimson Rogue", dominantColors: ["red","crimson"], folder: "new", file: "01_Crimson_Rogue.png", unlockRank: null, bg: "#08080c" },
  { key: "new/02_Scarlet_Spectre", name: "Scarlet Spectre", spec: "Scarlet Spectre", dominantColors: ["red","crimson"], folder: "new", file: "02_Scarlet_Spectre.png", unlockRank: null, bg: "#08080c" },
  { key: "new/05_Inferno_Warden", name: "Inferno Warden", spec: "Inferno Warden", dominantColors: ["red","crimson"], folder: "new", file: "05_Inferno_Warden.png", unlockRank: null, bg: "#08080c" },
  { key: "new/08_Bloodline_Assassin", name: "Bloodline Assassin", spec: "Bloodline Assassin", dominantColors: ["red","crimson"], folder: "new", file: "08_Bloodline_Assassin.png", unlockRank: null, bg: "#08080c" },
  { key: "new/14_Rift_Reaper", name: "Rift Reaper", spec: "Rift Reaper", dominantColors: ["red","crimson"], folder: "new", file: "14_Rift_Reaper.png", unlockRank: null, bg: "#08080c" },
  { key: "new/03_Gilded_Sovereign", name: "Gilded Sovereign", spec: "Gilded Sovereign", dominantColors: ["gold","amber"], folder: "new", file: "03_Gilded_Sovereign.png", unlockRank: "validator", bg: "#08080c" },
  { key: "new/07_Ember_Runner", name: "Ember Runner", spec: "Ember Runner", dominantColors: ["gold","amber"], folder: "new", file: "07_Ember_Runner.png", unlockRank: "validator", bg: "#08080c" },
  { key: "new/09_Solar_Knight", name: "Solar Knight", spec: "Solar Knight", dominantColors: ["gold","amber"], folder: "new", file: "09_Solar_Knight.png", unlockRank: "validator", bg: "#08080c" },
  { key: "new/11_Cinder_Phantom", name: "Cinder Phantom", spec: "Cinder Phantom", dominantColors: ["gold","amber"], folder: "new", file: "11_Cinder_Phantom.png", unlockRank: "validator", bg: "#08080c" },
  { key: "new/13_Halo_Wanderer", name: "Halo Wanderer", spec: "Halo Wanderer", dominantColors: ["gold","amber"], folder: "new", file: "13_Halo_Wanderer.png", unlockRank: "validator", bg: "#08080c" },
  { key: "new/18_Hellfire_Titan", name: "Hellfire Titan", spec: "Hellfire Titan", dominantColors: ["gold","amber"], folder: "new", file: "18_Hellfire_Titan.png", unlockRank: "validator", bg: "#08080c" },
  { key: "new/19_Goldrush", name: "Goldrush", spec: "Goldrush", dominantColors: ["gold","amber"], folder: "new", file: "19_Goldrush.png", unlockRank: "validator", bg: "#08080c" },
  { key: "new/04_Violet_Oracle", name: "Violet Oracle", spec: "Violet Oracle", dominantColors: ["purple","violet"], folder: "new", file: "04_Violet_Oracle.png", unlockRank: null, bg: "#08080c" },
  { key: "new/10_Void_Drifter", name: "Void Drifter", spec: "Void Drifter", dominantColors: ["purple","violet"], folder: "new", file: "10_Void_Drifter.png", unlockRank: null, bg: "#08080c" },
  { key: "new/12_Magenta_Overdrive", name: "Magenta Overdrive", spec: "Magenta Overdrive", dominantColors: ["purple","violet"], folder: "new", file: "12_Magenta_Overdrive.png", unlockRank: null, bg: "#08080c" },
  { key: "new/15_Lunar_Cat", name: "Lunar Cat", spec: "Lunar Cat", dominantColors: ["purple","violet"], folder: "new", file: "15_Lunar_Cat.png", unlockRank: null, bg: "#08080c" },
  { key: "new/16_Frostbite", name: "Frostbite", spec: "Frostbite", dominantColors: ["purple","violet"], folder: "new", file: "16_Frostbite.png", unlockRank: null, bg: "#08080c" },
  { key: "new/20_Abyss_Protocol", name: "Abyss Protocol", spec: "Abyss Protocol", dominantColors: ["purple","violet"], folder: "new", file: "20_Abyss_Protocol.png", unlockRank: null, bg: "#08080c" },
  { key: "new/06_Neon_Rebel", name: "Neon Rebel", spec: "Neon Rebel", dominantColors: ["blue"], folder: "new", file: "06_Neon_Rebel.png", unlockRank: null, bg: "#08080c" },
  { key: "new/17_Pulse_Architect", name: "Pulse Architect", spec: "Pulse Architect", dominantColors: ["blue"], folder: "new", file: "17_Pulse_Architect.png", unlockRank: null, bg: "#08080c" },
  { key: "new/01_Hooded_Hacker", name: "Hooded Hacker", spec: "Hooded Hacker", dominantColors: ["blue"], folder: "new", file: "01_Hooded_Hacker.webp", unlockRank: null, bg: "#070709" },
  { key: "new/02_Dread_Runner", name: "Dread Runner", spec: "Dread Runner", dominantColors: ["blue"], folder: "new", file: "02_Dread_Runner.webp", unlockRank: null, bg: "#070709" },
  { key: "new/03_Iron_Ronin", name: "Iron Ronin", spec: "Iron Ronin", dominantColors: ["blue"], folder: "new", file: "03_Iron_Ronin.webp", unlockRank: null, bg: "#070709" },
  { key: "new/04_Night_Operative", name: "Night Operative", spec: "Night Operative", dominantColors: ["blue"], folder: "new", file: "04_Night_Operative.webp", unlockRank: null, bg: "#070709" },
  { key: "new/05_Flame_Rebel", name: "Flame Rebel", spec: "Flame Rebel", dominantColors: ["blue"], folder: "new", file: "05_Flame_Rebel.webp", unlockRank: null, bg: "#070709" },
  { key: "new/06_Chrome_Pilot", name: "Chrome Pilot", spec: "Chrome Pilot", dominantColors: ["blue"], folder: "new", file: "06_Chrome_Pilot.webp", unlockRank: null, bg: "#070709" },
  { key: "new/07_Desert_Viper", name: "Desert Viper", spec: "Desert Viper", dominantColors: ["blue"], folder: "new", file: "07_Desert_Viper.webp", unlockRank: null, bg: "#070709" },
  { key: "new/08_Hellguard", name: "Hellguard", spec: "Hellguard", dominantColors: ["blue"], folder: "new", file: "08_Hellguard.webp", unlockRank: null, bg: "#070709" },
  { key: "new/09_Shadow_Assassin", name: "Shadow Assassin", spec: "Shadow Assassin", dominantColors: ["blue"], folder: "new", file: "09_Shadow_Assassin.webp", unlockRank: null, bg: "#070709" },
  { key: "new/10_Tactical_Enforcer", name: "Tactical Enforcer", spec: "Tactical Enforcer", dominantColors: ["blue"], folder: "new", file: "10_Tactical_Enforcer.webp", unlockRank: null, bg: "#070709" },
  { key: "new/11_Demon_Knight", name: "Demon Knight", spec: "Demon Knight", dominantColors: ["blue"], folder: "new", file: "11_Demon_Knight.webp", unlockRank: null, bg: "#070709" },
  { key: "new/12_Pulse_Maestro", name: "Pulse Maestro", spec: "Pulse Maestro", dominantColors: ["blue"], folder: "new", file: "12_Pulse_Maestro.webp", unlockRank: null, bg: "#070709" },
  { key: "new/13_Street_Phantom", name: "Street Phantom", spec: "Street Phantom", dominantColors: ["blue"], folder: "new", file: "13_Street_Phantom.webp", unlockRank: null, bg: "#070709" },
  { key: "new/14_Armored_Sentinel", name: "Armored Sentinel", spec: "Armored Sentinel", dominantColors: ["blue"], folder: "new", file: "14_Armored_Sentinel.webp", unlockRank: null, bg: "#070709" },
  { key: "new/15_Ember_King", name: "Ember King", spec: "Ember King", dominantColors: ["blue"], folder: "new", file: "15_Ember_King.webp", unlockRank: null, bg: "#070709" },
  { key: "new/16_Goggle_Tech", name: "Goggle Tech", spec: "Goggle Tech", dominantColors: ["blue"], folder: "new", file: "16_Goggle_Tech.webp", unlockRank: null, bg: "#070709" },
  { key: "new/17_Solar_Pilot", name: "Solar Pilot", spec: "Solar Pilot", dominantColors: ["solar"], folder: "new", file: "17_Solar_Pilot.webp", unlockRank: "validator", bg: "#070709" },
  { key: "new/18_Obsidian_Rogue", name: "Obsidian Rogue", spec: "Obsidian Rogue", dominantColors: ["blue"], folder: "new", file: "18_Obsidian_Rogue.webp", unlockRank: null, bg: "#070709" },
  { key: "new/19_Star_Commander", name: "Star Commander", spec: "Star Commander", dominantColors: ["blue"], folder: "new", file: "19_Star_Commander.webp", unlockRank: null, bg: "#070709" },
  { key: "new/20_Imperial_Warden", name: "Imperial Warden", spec: "Imperial Warden", dominantColors: ["blue"], folder: "new", file: "20_Imperial_Warden.webp", unlockRank: null, bg: "#070709" },
] as const;
