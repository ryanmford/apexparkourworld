/**
 * Zero-dependency class name joiner. Kept in a leaf module so UI primitives
 * do not pull the full `apw-utils` barrel into cold-boot entry chunks.
 */
export const cn = (...classes: (string | undefined | null | false)[]): string =>
  classes.filter(Boolean).join(" ");
