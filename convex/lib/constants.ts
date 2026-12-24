import { v, type Infer } from "convex/values";

export const TOOL_CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const TOOL_CONDITIONS = ["new", "good", "fair", "worn"] as const;

export const CONDITION_LABELS: Record<ToolCondition, string> = {
  new: "Like new",
  good: "Good",
  fair: "Fair",
  worn: "Well used",
};

export const LOAN_STATUSES = [
  "pending",
  "approved",
  "declined",
  "returned",
  "cancelled",
] as const;

export const ROLES = ["user", "admin"] as const;

export const vCategory = v.union(...TOOL_CATEGORIES.map((c) => v.literal(c)));
export const vCondition = v.union(...TOOL_CONDITIONS.map((c) => v.literal(c)));
export const vLoanStatus = v.union(...LOAN_STATUSES.map((s) => v.literal(s)));
export const vRole = v.union(...ROLES.map((r) => v.literal(r)));

export type ToolCategory = Infer<typeof vCategory>;
export type ToolCondition = Infer<typeof vCondition>;
export type LoanStatus = Infer<typeof vLoanStatus>;
export type Role = Infer<typeof vRole>;

export const LIMITS = {
  toolName: 80,
  toolDescription: 500,
  loanNote: 300,
  maxLoanDays: 60,
} as const;
