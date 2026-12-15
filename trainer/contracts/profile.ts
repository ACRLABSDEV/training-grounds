export interface ProfileGearItem {
  slot: string;
  id: number;
  name: string;
  enchant: number;
  origin: "worn" | "planned-and-owned" | "off-hand-macro" | "missing";
  source?: "equipment" | "inventory" | "bank";
  note?: string;
}

export interface ProfileBind {
  key: string;
  command: string;
  slot: number | null;
  paged: boolean;
  origin: "bindings-file" | "client-default" | "owner-confirmed";
}

export interface ProfileSlot {
  type: "spell" | "macro" | "item" | "mount" | "other";
  name: string;
  id: number | null;
  trainerName?: string;
  trainerReason?: string;
}

export interface ProfileMacro {
  body: string;
  trainerBody?: string;
  trainerReason?: string;
}

export interface ProfileBar {
  id: "main" | "bottomLeft" | "bottomRight" | "right" | "left" | "bar5" | "bar6" | "bar7";
  commandPrefix: string;
  firstSlot: number | null;
  buttons: number;
  visible: boolean | null;
  position: { point: string; x: number; y: number; scale: number; rows: number; vertical: boolean } | null;
}

export interface ProfileNote {
  id: string;
  text: string;
  usedInstead: string;
  howToConfirm: string;
}

export interface Profile {
  schema: 1;
  ragePotion?: "none" | "great" | "mighty";
  capturedAt: string;
  bankCapturedAt: string | null;
  itemCounts?: Record<string, number>;
  savedSpells?: string[];
  character: { name: string; race: string; class: string; level: number };
  talents: {
    saved: { spec: "arms" | "fury" | "protection" | "mixed"; nodes: { name: string; rank: number; maxRanks: number }[] };
    trainer: { string: string; origin: "saved" | "assumed-standard-fury" };
  };
  gear: {
    worn: ProfileGearItem[];
    trainer: ProfileGearItem[];
    planned?: ProfileGearItem[];
    previous?: { capturedAt: string; worn: ProfileGearItem[] };
  };
  binds: ProfileBind[];
  stancePages: { battle: number; defensive: number; berserker: number };
  slots: Record<string, ProfileSlot>;
  macros: Record<string, ProfileMacro>;
  bars: ProfileBar[];
  hud: { foreverWarriorHud: Record<string, unknown> | null; swingsmith: Record<string, unknown> | null };
  client: { windowResolution: string | null; uiScale: number | null; cvars: Record<string, string> };
  assumptions: ProfileNote[];
  gaps: ProfileNote[];
}

export const SLOT_RULES = {
  ACTIONBUTTON: "slot = stancePages[current stance] + n - 1",
  MULTIACTIONBAR1BUTTON: "slot = 60 + n (bottom left bar)",
  MULTIACTIONBAR2BUTTON: "slot = 48 + n (bottom right bar)",
  MULTIACTIONBAR3BUTTON: "slot = 24 + n (right bar)",
  MULTIACTIONBAR4BUTTON: "slot = 36 + n (left bar)",
  MULTIACTIONBAR5BUTTON: "slot = 144 + n",
  MULTIACTIONBAR6BUTTON: "slot = 156 + n",
  MULTIACTIONBAR7BUTTON: "slot = 168 + n",
  keyOrder: "modifier prefixes in the order ALT- CTRL- SHIFT- META-, then the key, as in bindings-cache.wtf",
} as const;
