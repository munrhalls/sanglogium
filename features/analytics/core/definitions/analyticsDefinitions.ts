import type { PeriodDays } from "@/features/analytics/core/types/analyticsTypes";

export const PERIODS: PeriodDays[] = [7, 30, 90];
export const LONGEST_DAYS = 180; // 90 days and the 90 before them
export const KEEP_DAYS = 200; // older visits are deleted
export const REPORTS_PER_MINUTE = 60; // from one network address, per running server copy

export const DIRECT = "direct";
export const NOT_KNOWN = "not known";
export const EVERYTHING_ELSE = "everything else";

export const SOURCES_SHOWN = 8;
export const ROWS_SHOWN = 10;
