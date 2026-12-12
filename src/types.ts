export type ThemeMode = "dark" | "light";
export type Track = "speed" | "skill" | "free";
export type Gender = "men" | "women" | "open";
export type ProfileSection = "players" | "setters" | "coaches";

export interface RunLog {
  id: string;
  track: Track;
  date: string;
  timestamp?: number;
  feedOrder?: number;
  course: string;
  location: string;
  city?: string;
  country?: string;
  flag?: string;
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

export interface SetterStats {
  totalSets: number;
  leadSets: number;
  assistSets: number;
  speedSets: number;
  skillSets: number;
  speedLeadSets: number;
  skillLeadSets: number;
  uniqueCities: number;
  uniqueCountries: number;
  cities?: string[];
  countries?: string[];
  latestSetDate?: string;
}

export interface SetterCourseLog {
  spotId: string;
  track: "speed" | "skill";
  name: string;
  role: "lead" | "assist";
  dateSet: string;
  timestamp?: number;
  city: string;
  state?: string;
  country: string;
  flag: string;
  lat?: number;
  lng?: number;
  rulesUrl?: string;
  googleMapsUrl?: string;
  lengthMeters?: number;
  courseType?: string;
}

export interface SpotFirstClear {
  athleteSlug: string;
  athleteName: string;
  athleteFlag?: string;
  date: string;
  videoUrl?: string;
}

export interface SpotClearerEntry {
  slug: string;
  date?: string;
  videoUrl?: string;
}

export interface SpotRecord {
  id: string;
  slug: string;
  track: "speed" | "skill";
  name: string;
  city: string;
  state?: string;
  country: string;
  flag: string;
  lat: number;
  lng: number;
  dateSet?: string;
  leadSlugs: string[];
  assistSlugs: string[];
  leadNames: string[];
  assistNames: string[];
  rulesUrl?: string;
  googleMapsUrl?: string;
  lengthMeters?: number;
  courseType?: string;
  points?: number;
  description?: string;
  courseId?: number;
  clearerCount?: number;
  clearClipCount?: number;
  firstClear?: SpotFirstClear;
  clearers?: SpotClearerEntry[];
}

export interface SetterCourseMeta {
  id: string;
  track: "speed" | "skill";
  name: string;
  city: string;
  country: string;
  leadSlugs: string[];
  assistSlugs: string[];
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
  track: "SPE" | "SKI" | "FRE";
  courses: AuditCourseEntry[];
}

export interface AthleteFeaturedClip {
  videoUrl: string;
  course: string;
  track: Track;
  date: string;
  city?: string;
  flag?: string;
}

export interface Athlete {
  id: string;
  slug: string;
  name: string;
  searchKey: string;
  gender: Gender;
  flag?: string;
  totalRuns: number;
  level: number;
  speedRuns: number;
  speedLevel: number;
  skillRuns: number;
  skillLevel: number;
  freeRuns: number;
  freeLevel: number;
  uniqueCities: number;
  uniqueCountries: number;
  cities: string[];
  countries: string[];
  homeCountry?: string;
  hometown?: string;
  instagram?: string;
  latestActivityDate?: string;
  featuredClip?: AthleteFeaturedClip;
  coaching?: CoachStats;
  setterStats?: SetterStats;
  foundations?: BeginnerCurriculum;
  videoProofCount?: number;
  clips30d?: number;
  clipsYear?: number;
  activeMonths?: number;
  currentMonthStreak?: number;
  bestMonthStreak?: number;
  courseSearchKey?: string;
  coachSearchKey?: string;
  setterSearchKey?: string;
  courseIds?: number[];
  setterCourseIds?: number[];
  detailsLoaded?: boolean;
  runs: RunLog[];
  audits: AuditMilestone[];
  setterCourses?: SetterCourseLog[];
}

export interface TickerEvent {
  id: string;
  type: "run" | "milestone" | "foundations" | "spot";
  athleteSlug: string;
  athleteName: string;
  athleteFlag: string;
  track?: Track;
  milestoneLevel?: number;
  spotId?: string;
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
  totalSetters?: number;
  totalRuns: number;
  totalClips?: number;
  totalSpeedRuns: number;
  totalSkillRuns: number;
  totalFreeRuns: number;
  totalFoundationsProofs?: number;
  totalCountries: number;
  totalCities: number;
  totalSpots: number;
  mappedSpots?: number;
  totalFoundationsEarned: number;
  totalEtherAthletes: number;
  totalVideoProofs: number;
  runsTrend: TrendPoint[];
  playersTrend: TrendPoint[];
  countriesTrend: TrendPoint[];
  spotsTrend?: TrendPoint[];
  coachesTrend: TrendPoint[];
}

export interface FoundationsCatalogItem {
  number: number;
  title: string;
  completedCount: number;
  proofCount: number;
  sampleVideoUrl?: string;
  sampleAthleteSlug?: string;
  sampleAthleteName?: string;
  sampleAthleteFlag?: string;
}

export interface ComputedAPWState {
  players: Athlete[];
  setters: Athlete[];
  coaches: Athlete[];
  allAthletes: Athlete[];
  spots: SpotRecord[];
  unmappedCourses?: SetterCourseMeta[];
  courseIndex?: string[];
  courseLabels?: string[];
  foundationsCatalog?: FoundationsCatalogItem[];
  recentEvents: TickerEvent[];
  kpiStats: KpiStats;
  generatedAt: number;
}

/**
 * Compact deduplicated wire format for /api/snapshot, snapshot.json, and IndexedDB.
 * Omits redundant `players`, `setters`, and `coaches` arrays (derived client-side from `allAthletes`).
 * Version 4 supports lean directory snapshots (`isDirectory: true`) where per-athlete
 * `runs`, `audits`, `setterCourses`, and `foundations.assignments` are hydrated on demand via `/api/athletes/:slug`.
 */
export interface SerializedAPWSnapshot {
  version: 3 | 4;
  isDirectory?: boolean;
  courseIndex?: string[];
  courseLabels?: string[];
  spots?: SpotRecord[];
  unmappedCourses?: SetterCourseMeta[];
  foundationsCatalog?: FoundationsCatalogItem[];
  allAthletes: Athlete[];
  recentEvents: TickerEvent[];
  kpiStats: KpiStats;
  generatedAt: number;
}
