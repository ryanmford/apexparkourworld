import { Award, MapPin, Shield, Timer, Target, Sparkles, Waypoints } from "lucide-react";

/**
 * Single semantic icon registry for APEX PARKOUR WORLD domain concepts.
 * Prevents icon drift (e.g., using MapPin instead of Waypoints for Course Setters).
 */
export const APW_ICONS = {
  spot: MapPin,
  setter: Waypoints,
  coach: Award,
  player: Shield,
  speed: Timer,
  skill: Target,
  free: Sparkles,
} as const;

export const SpotIcon = APW_ICONS.spot;
export const SetterIcon = APW_ICONS.setter;
export const CoachIcon = APW_ICONS.coach;
