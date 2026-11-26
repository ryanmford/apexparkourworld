export type AthleteType = "standard" | "premium";
export type Track = "speed" | "skill" | "style";
export type Gender = "men" | "women" | "open";

export interface RunLog {
  id: string;
  track: Track;
  date: string;
  course: string;
  location: string;
  city?: string;
  country?: string;
  flag?: string;
  points?: number;
  videoUrl?: string;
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
  sponsoredCourses: string[];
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
  totalSpeedRuns: number;
  totalSkillRuns: number;
  totalStyleRuns: number;
  totalCountries: number;
  totalCities: number;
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
  recentEvents: TickerEvent[];
  kpiStats: KpiStats;
  generatedAt: number;
}
