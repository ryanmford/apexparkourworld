export interface StatDefinition {
  title: string;
  body: string;
}

export const STAT_DEFINITIONS = {
  globalMission: {
    title: "100 · 1K · 1K · 10K Mission",
    body: "Grow the open-world parkour record to 100 countries, 1,000 verified players, 1,000 permanent outdoor spots, and 10,000 public video clips.",
  },
  levelUpSystem: {
    title: "Level-Up System (0–100+)",
    body: "1 verified unique course clear or challenge = +1 level independently in Speed, Skill, and Free across 12 tiers from Zero (0) and White (1–9) to Onyx (90–99) and Ether (100+).",
  },
  speedLevel: {
    title: "Speed Level",
    body: "Each unique verified outdoor Speed Course clear adds +1 Speed level. Repeat personal records on the same course are preserved in your Run Log without inflating level.",
  },
  skillLevel: {
    title: "Skill Level",
    body: "Each unique verified outdoor Skill Challenge clear adds +1 Skill level across technical, precision, and power lines.",
  },
  freeLevel: {
    title: "Free Level",
    body: "Each verified creative Free Run line adds +1 Free level.",
  },
  runs: {
    title: "Verified Runs",
    body: "Total unique verified clears across Speed, Skill, and Free (1 run = +1 discipline level).",
  },
  clips: {
    title: "Verified Clips",
    body: "All public video proofs on your record, combining unique Speed, Skill, and Free runs, repeat PR improvements, and 24-assignment Foundations video proofs.",
  },
  sets: {
    title: "Verified Spots Set",
    body: "Permanent outdoor Speed Courses and Skill Challenges mapped with GPS coordinates and public rules videos, crediting both lead and assist setters.",
  },
  explored: {
    title: "Recorded Geography",
    body: "Distinct cities and countries where an athlete has logged verified runs or set permanent outdoor spots.",
  },
  foundations: {
    title: "Foundations Badge",
    body: "Earned by completing all 24 beginner parkour curriculum assignments, each backed by a public video proof link.",
  },
  coachingCerts: {
    title: "Coaching Certifications",
    body: "Four standalone credentials — LVL 1, Strength, Speed, and LVL 2 — each earned independently at 100% (up to 400 total certification points).",
  },
} as const satisfies Record<string, StatDefinition>;

export type StatDefinitionKey = keyof typeof STAT_DEFINITIONS;

export function getCompareRowHintKey(label: string): StatDefinitionKey | null {
  switch (label) {
    case "Speed Level":
      return "speedLevel";
    case "Skill Level":
      return "skillLevel";
    case "Free Level":
      return "freeLevel";
    case "Total Runs":
      return "runs";
    case "Total Clips":
      return "clips";
    case "Courses Set":
      return "sets";
    case "Countries":
    case "Cities":
    case "Countries Set":
    case "Cities Set":
      return "explored";
    case "Certs Earned":
      return "coachingCerts";
    case "Foundations Proofs":
      return "foundations";
    default:
      return null;
  }
}
