// When the streak flame grows.

/** Days at which the flame reaches its next size. */
export const MILESTONES = [1, 3, 7, 14, 30, 100];

/** 0 (no flame) to 6 (the biggest). */
export const flameLevel = (days: number) => MILESTONES.filter((m) => days >= m).length;
/** The next streak length that makes the flame bigger, or null at the biggest. */
export const nextMilestone = (days: number) => MILESTONES.find((m) => m > days) ?? null;
