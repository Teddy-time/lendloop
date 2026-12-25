import { ConvexError } from "convex/values";
import { LIMITS } from "./constants";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function cleanText(
  value: string,
  field: string,
  maxLength: number,
): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ConvexError(`${field} is required`);
  }
  if (trimmed.length > maxLength) {
    throw new ConvexError(`${field} must be at most ${maxLength} characters`);
  }
  return trimmed;
}

export function cleanOptionalText(
  value: string | undefined,
  field: string,
  maxLength: number,
): string | undefined {
  if (value === undefined || value.trim().length === 0) {
    return undefined;
  }
  return cleanText(value, field, maxLength);
}

export function assertValidDate(value: string, field: string): number {
  if (!DATE_RE.test(value)) {
    throw new ConvexError(`${field} must be a YYYY-MM-DD date`);
  }
  const ms = Date.parse(`${value}T00:00:00Z`);
  // Date.parse rolls invalid dates like 2026-02-31 forward, so round-trip check.
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new ConvexError(`${field} is not a valid calendar date`);
  }
  return ms;
}

export function todayUtc(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function validateLoanDates(
  startDate: string,
  endDate: string,
  now: number,
): void {
  const start = assertValidDate(startDate, "Start date");
  const end = assertValidDate(endDate, "End date");
  // One day of slack so users ahead of UTC can still pick "today".
  const earliest = Date.parse(`${todayUtc(now)}T00:00:00Z`) - DAY_MS;
  if (start < earliest) {
    throw new ConvexError("Start date cannot be in the past");
  }
  if (end < start) {
    throw new ConvexError("End date must be on or after the start date");
  }
  if ((end - start) / DAY_MS + 1 > LIMITS.maxLoanDays) {
    throw new ConvexError(
      `Loans can be at most ${LIMITS.maxLoanDays} days long`,
    );
  }
}
