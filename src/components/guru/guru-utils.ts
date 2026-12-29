export {
  INPUT_CLASS,
  LABEL_CLASS,
  SEARCH_INPUT_CLASS,
  SELECT_CLASS,
  TABLE_WRAP_CLASS,
  TD_CLASS,
  TD_COMPACT_CLASS,
  TH_CLASS,
  TH_COMPACT_CLASS,
  formatDateInput,
  formatDateTime,
  formatKloter,
  formatScore,
  getAttemptSession,
  getAttemptStudent,
  getInitials,
  getStudentSchoolName,
  getSubject,
  oneRelation,
  slugifyFilenamePart,
} from "@/components/admin/admin-utils";

export type { NotifyAdmin } from "@/components/admin/admin-utils";

export const DIFFICULTY_OPTIONS = [
  { value: "easy", label: "Mudah" },
  { value: "medium", label: "Sedang" },
  { value: "hard", label: "Sulit" },
] as const;

export type DifficultyValue = (typeof DIFFICULTY_OPTIONS)[number]["value"];

export const FILE_TYPE_OPTIONS = ["PDF", "Video", "Modul", "Link"] as const;

export function normalizeDifficulty(
  value: string | null | undefined
): DifficultyValue {
  const key = (value ?? "").trim().toLowerCase();
  if (key === "easy" || key === "mudah") return "easy";
  if (key === "hard" || key === "sulit") return "hard";
  return "medium";
}

export function translateDifficulty(value: string | null | undefined): string {
  const normalized = normalizeDifficulty(value);
  return (
    DIFFICULTY_OPTIONS.find((item) => item.value === normalized)?.label ??
    "Sedang"
  );
}

export function difficultyBadgeClass(
  value: string | null | undefined
): string {
  const normalized = normalizeDifficulty(value);
  if (normalized === "easy") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (normalized === "hard") {
    return "border-red-200 bg-red-50 text-red-700";
  }
  return "border-amber-200 bg-amber-50 text-amber-800";
}
