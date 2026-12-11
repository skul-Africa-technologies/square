export const UNIT_NAME = "cluster" as const;
export const UNIT_NAME_PLURAL = "clusters" as const;
export const UNIT_TITLE = "Cluster";
export const UNIT_TITLE_PLURAL = "Clusters";
export const ASSET_LABEL = "asset";

export function unitTitle(name: string) {
  return name;
}

export const copy = {
  login: {
    heroTitle: "The future of tech and creatives.",
    heroSubtitle: "Find your people. Join the clusters that matter, and do what you came to do.",
    welcome: "Welcome to the Square.",
  },
  home: {
    greeting: "Good evening",
    title: "Your campus, connected",
  },
  unit: {
    name: UNIT_NAME,
    plural: UNIT_NAME_PLURAL,
    title: UNIT_TITLE,
    titlePlural: UNIT_TITLE_PLURAL,
    join: `Join ${UNIT_NAME}`,
    joinNamed: (name: string) => `Join ${name}`,
    joinedToast: (name: string) => `Joined ${name}`,
    find: `Find ${UNIT_NAME_PLURAL}`,
    create: `Create ${UNIT_NAME}`,
    createTitle: `Create ${UNIT_NAME}`,
    leave: `Leave ${UNIT_NAME}`,
    settings: `${UNIT_TITLE} settings`,
    searchPlaceholder: `Search ${UNIT_NAME_PLURAL}`,
    searchLabel: `Search public ${UNIT_NAME_PLURAL}`,
    photo: `${UNIT_TITLE} photo`,
    rules: `${UNIT_TITLE} rules`,
    nameLabel: `${UNIT_TITLE} name`,
    publicLabel: `Public ${UNIT_NAME}`,
    privateLabel: `Private ${UNIT_NAME}`,
    deleteLabel: `Delete ${UNIT_NAME}`,
    members: `Members of this ${UNIT_NAME}`,
    empty: `No ${UNIT_NAME_PLURAL} yet.`,
    notFound: `${UNIT_TITLE} not found`,
    notFoundHint: `This ${UNIT_NAME} may have been removed or is no longer available.`,
    loadError: `Could not load this ${UNIT_NAME}.`,
    preview: `You are previewing this ${UNIT_NAME}`,
    about: `About this ${UNIT_NAME}`,
    photoUpdated: `${UNIT_TITLE} photo updated.`,
    permissions: `Manage admins, members, and ${UNIT_NAME} assets.`,
    joinError: `Could not join this ${UNIT_NAME} with the invite.`,
  },
} as const;
