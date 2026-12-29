import type {
  ExamAttempt,
  ExamSession,
  MaybeRelation,
  Profile,
  Subject,
} from "@/types/database";

export type AdminTabKey = "ringkasan" | "sesi" | "peserta" | "rekap";

export type ToastType = "success" | "error" | "info";

export interface AdminToastState {
  type: ToastType;
  message: string;
}

export type NotifyAdmin = (type: ToastType, message: string) => void;

export const INPUT_CLASS =
  "h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] placeholder:text-slate-400 shadow-[0_2px_0_0_#E2E8F0] outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-[#64748B]";

export const SELECT_CLASS = `${INPUT_CLASS} cursor-pointer`;

export const SEARCH_INPUT_CLASS =
  "h-10 w-full rounded-xl border border-[#E2E8F0] bg-white pl-10 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 shadow-[0_2px_0_0_#E2E8F0] outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-[#64748B]";

export const LABEL_CLASS =
  "mb-1.5 block text-xs font-bold text-[#475569]";

export const TABLE_WRAP_CLASS =
  "overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]";

export const TH_CLASS =
  "whitespace-nowrap px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#64748B]";

export const TD_CLASS =
  "whitespace-nowrap px-4 py-3 text-sm text-[#334155]";

export const TH_COMPACT_CLASS =
  "whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wide text-[#64748B]";

export const TD_COMPACT_CLASS =
  "whitespace-nowrap px-3 py-2.5 text-sm text-[#334155]";

export function oneRelation<T>(value: MaybeRelation<T>): T | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export function getStudentSchoolName(
  profile: Profile | null | undefined
): string {
  if (!profile) return "-";
  const school = oneRelation(profile.schools);
  return school?.name || "-";
}

export function getAttemptStudent(attempt: ExamAttempt): Profile | null {
  return oneRelation(attempt.profiles);
}

export function getAttemptSession(attempt: ExamAttempt): ExamSession | null {
  return oneRelation(attempt.exam_sessions);
}

export function getSubject(
  value: Subject | MaybeRelation<Subject> | null | undefined
): Subject | null {
  return oneRelation(value);
}

export function formatScore(score: unknown): string {
  const value = Number(score);
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatDateTimeParts(
  start: string | null | undefined,
  end: string | null | undefined
): string {
  if (!start && !end) return "-";
  return `${formatDateTime(start)} - ${formatDateTime(end)}`;
}

export function formatKloter(value: number | null | undefined): string {
  if (value === 1 || value === 2) return `Sesi ${value}`;
  return "Terbuka";
}

export function formatDateInput(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}

export function slugifyFilenamePart(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
