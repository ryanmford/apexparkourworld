export type ThemeMode = "dark" | "light";
export type AthleteType = "standard" | "premium";
export type Track = "speed" | "skill" | "style";
export type Gender = "men" | "women" | "open";

export interface RunLog {
  id: string;
  track: Track;
  date: string;
  timestamp?: number;
  course: string;
  location: string;
  city?: string;
  country?: string;
  flag?: string;
  points?: number;
  videoUrl?: string;
  repeatIndex?: number;
}

export interface CoachStats {
  l1: number;
  strength: number;
  speed: number;
  l2: number;
  total: number;
}

export interface CurriculumAssignment {
  number: number;
  title: string;
  completed: boolean;
  checkedWithoutProof?: boolean;
  videoUrl?: string;
  date?: string;
}

export interface BeginnerCurriculum {
  completedCount: number;
  totalCount: number;
  videoProofCount: number;
  earned: boolean;
  assignments: CurriculumAssignment[];
}

export interface AuditCourseEntry {
  name: string;
  date: string;
  flag: string;
  videoUrl?: string;
}

export interface AuditMilestone {
  level: number;
  date: string;
  timestamp?: number;
  track: "SPD" | "SKL" | "STL";
  courses: AuditCourseEntry[];
  verifiedCount: number;
}

export interface Athlete {
  id: string;
  slug: string;
  name: string;
  searchKey: string;
  type: AthleteType;
  gender: Gender;
  flag?: string;
  totalRuns: number;
  level: number;
  speedRuns: number;
  speedLevel: number;
  skillRuns: number;
  skillLevel: number;
  styleRuns: number;
  styleLevel: number;
  uniqueCities: number;
  uniqueCountries: number;
  cities: string[];
  countries: string[];
  latestActivityDate?: string;
  coaching?: CoachStats;
  foundations?: BeginnerCurriculum;
  videoProofCount?: number;
  courseSearchKey?: string;
  courseIds?: number[];
  detailsLoaded?: boolean;
  runs: RunLog[];
  audits: AuditMilestone[];
}

export interface TickerEvent {
  id: string;
  type: "run" | "milestone" | "foundations";
  athleteSlug: string;
  athleteName: string;
  athleteFlag: string;
  track?: Track;
  milestoneLevel?: number;
  title: string;
  subtitle: string;
  date: string;
  timestamp: number;
  videoUrl?: string;
}

export interface TrendPoint {
  label: string;
  value: number;
}

export interface KpiStats {
  totalPlayers: number;
  totalCoaches: number;
  totalRuns: number;
  totalClips?: number;
  totalSpeedRuns: number;
  totalSkillRuns: number;
  totalStyleRuns: number;
  totalFoundationsProofs?: number;
  totalCountries: number;
  totalCities: number;
  totalSpots: number;
  totalFoundationsEarned: number;
  totalEtherAthletes: number;
  totalVideoProofs: number;
  runsTrend: TrendPoint[];
  playersTrend: TrendPoint[];
  countriesTrend: TrendPoint[];
  coachesTrend: TrendPoint[];
}

export interface ComputedAPWState {
  players: Athlete[];
  coaches: Athlete[];
  allAthletes: Athlete[];
  courseIndex?: string[];
  courseLabels?: string[];
  recentEvents: TickerEvent[];
  kpiStats: KpiStats;
  generatedAt: number;
}

/**
 * Compact deduplicated wire format for /api/snapshot, snapshot.json, and IndexedDB.
 * Omits redundant `players` and `coaches` arrays (derived client-side from `allAthletes`).
 * Version 4 supports lean directory snapshots (`isDirectory: true`) where per-athlete
 * `runs`, `audits`, and `foundations.assignments` are hydrated on demand via `/api/athletes/:slug`.
 */
export interface SerializedAPWSnapshot {
  version: 3 | 4;
  isDirectory?: boolean;
  courseIndex?: string[];
  courseLabels?: string[];
  allAthletes: Athlete[];
  recentEvents: TickerEvent[];
  kpiStats: KpiStats;
  generatedAt: number;
}
