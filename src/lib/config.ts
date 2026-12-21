/**
 * Central APEX PARKOUR WORLD configuration constants.
 * Kept in a zero-dependency leaf module so server routes, sheet fetchers,
 * and UI shell primitives can import it without pulling the full `apw-utils` barrel.
 */
export const CONFIG = {
  SNAPSHOT_KEY: "apw_snapshot_vault_v6",
  ETAG_KEY: "apw_snapshot_etag_v6",
  LEGACY_CACHE_KEYS: [
    "apw_snapshot_vault_v2",
    "apw_snapshot_etag_v2",
    "apw_snapshot_vault_v3",
    "apw_snapshot_etag_v3",
    "apw_snapshot_vault_v4",
    "apw_snapshot_etag_v4",
    "apw_snapshot_vault_v5",
    "apw_snapshot_etag_v5",
    "apw_athlete_detail_lru_v1",
    "apw_athlete_detail_lru_v2",
  ],
  THEME_KEY: "apw_theme_v1",
  REFRESH_INTERVAL_MS: 2 * 60 * 1000,
  SPEED_SHEET_ID: "1DcLZyAO2QZij_176vsC7_rWWTVbxwt8X9Jw7YWM_7j4",
  SKILL_SHEET_ID: "19qI0mQJc4iW_tz-OycA1atgAM4qMzrS_diChMAbrobo",
  COACHES_SHEET_ID: "1m7E-gBABELz5qRr6YvhkQXqLAK6QEunLYQ5LVRjZjFY",
  GIDS: {
    COURSE_STATS: "1961325686",
    RANKINGS_M: "595214914",
    RANKINGS_F: "566627843",
    LIVE_FEED: "623600169",
    FREE_LIVE_FEED: "31311793",
    COACHES_OVERALL: "655032807",
  },
  LINKS: {
    HQ: "https://apexmovement.co",
    COACH_MENTORSHIP: "https://apexmovement.co/coach",
    SCALING_SKOOL: "https://apexmovement.co/coach",
    DENVER: "https://apexdenver.com",
    SHOP: "https://shop.apexmovement.com/",
    SUBSTACK: "https://apexmovement.substack.com/",
    SPEED_RUN: "https://apexspeedrun.com",
    SKILL_RUN: "https://apexskillrun.com",
    SKOOL: "https://www.skool.com/apexmovement",
    SKOOL_VERIFY: "https://www.skool.com/apexmovement",
    GOOGLE_DRIVE: "https://drive.google.com/drive/folders/1EPR8ZK09w8PtZ9XrC7N7lW7P8nPJ-anN?usp=sharing",
    INSTAGRAM: "https://www.instagram.com/apexmovement/",
    YOUTUBE: "https://www.youtube.com/apexmovement",
  },
  MISSION: {
    COUNTRIES_GOAL: 100,
    PLAYERS_GOAL: 1000,
    SPOTS_GOAL: 1000,
    CLIPS_GOAL: 10000,
  },
} as const;

export const FOUNDATIONS_REQUIRED_CLIPS = 24;
