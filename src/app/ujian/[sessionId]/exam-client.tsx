"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CircleX,
  Clock,
  Cloud,
  CloudUpload,
  Flag,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Save,
  Trophy,
  WifiOff,
  X,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import { supabase } from "@/lib/supabase";
import type {
  AttemptReviewItem,
  ExamAttempt,
  ExamSession,
  QuestionPublic,
  Subject,
} from "@/types/database";

type Phase = "loading" | "exam" | "result" | "error";

interface ExamDraft {
  answers: Record<string, string>;
  doubtFlags: string[];
  updatedAt: number;
}

const LINK_BUTTON_BASE =
  "inline-flex h-11 w-full select-none items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-all duration-75 active:translate-y-[4px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2";

const LINK_PRIMARY = `${LINK_BUTTON_BASE} border border-transparent bg-[#2563EB] text-white shadow-[0_4px_0_0_#1E40AF] hover:bg-[#1D4ED8]`;

function getSubject(value: unknown): Subject | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] as Subject) ?? null;
  return value as Subject;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatRemaining(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

function formatTimeOfDay(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function formatScore(score: unknown): string {
  const value = Number(score);
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function translateDifficulty(value: string | null | undefined): string | null {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  const labels: Record<string, string> = {
    easy: "Mudah",
    medium: "Sedang",
    hard: "Sulit",
  };
  return labels[key] ?? value;
}

function normalizeAnswers(value: unknown): Record<string, string> {
  let target = value;
  if (typeof target === "string") {
    try {
      target = JSON.parse(target);
    } catch {
      return {};
    }
  }
  if (!target || typeof target !== "object" || Array.isArray(target)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(target as Record<string, unknown>)) {
    if (typeof item === "string") result[key] = item;
  }
  return result;
}

function normalizeDoubtFlags(value: unknown): string[] {
  let target = value;
  if (typeof target === "string") {
    try {
      target = JSON.parse(target);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(target)) return [];
  return Array.from(
    new Set(target.filter((item): item is string => typeof item === "string"))
  );
}

function extractAttempt(data: unknown): ExamAttempt | null {
  if (Array.isArray(data)) {
    return (data[0] as ExamAttempt) ?? null;
  }
  if (data && typeof data === "object") {
    return data as ExamAttempt;
  }
  return null;
}

function parseRpcTimestamp(data: unknown): Date {
  if (typeof data === "string") {
    const parsed = new Date(data);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (data && typeof data === "object") {
    const candidate = Array.isArray(data) ? data[0] : data;
    if (candidate && typeof candidate === "object") {
      const record = candidate as Record<string, unknown>;
      const raw =
        record.now ??
        record.current_timestamp ??
        record.timestamp ??
        Object.values(record)[0];
      if (typeof raw === "string") {
        const parsed = new Date(raw);
        if (!Number.isNaN(parsed.getTime())) return parsed;
      }
    }
  }
  return new Date();
}

function areAnswersEqual(
  a: Record<string, string>,
  b: Record<string, string>
): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => a[key] === b[key]);
}

function areFlagsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((flag) => setB.has(flag));
}

function safeStorageGet(key: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Penyimpanan lokal tidak tersedia; progres tetap dikirim lewat sinkronisasi.
  }
}

function safeStorageRemove(key: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Abaikan bila penyimpanan lokal tidak tersedia.
  }
}

function readDraft(key: string): ExamDraft | null {
  const raw = safeStorageGet(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ExamDraft> | null;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      answers: normalizeAnswers(parsed.answers),
      doubtFlags: normalizeDoubtFlags(parsed.doubtFlags),
      updatedAt:
        typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function mapStartError(message: string): string {
  const normalized = message.toLowerCase();
  if (
    normalized.includes("not active") ||
    normalized.includes("tidak aktif")
  ) {
    return "Sesi ujian ini sedang tidak aktif. Hubungi guru atau admin sekolah.";
  }
  if (
    normalized.includes("not found") ||
    normalized.includes("does not exist") ||
    normalized.includes("tidak ditemukan")
  ) {
    return "Sesi ujian tidak ditemukan. Kembali ke dashboard dan pilih sesi yang tersedia.";
  }
  if (
    normalized.includes("permission") ||
    normalized.includes("row-level security") ||
    normalized.includes("policy") ||
    normalized.includes("jwt")
  ) {
    return "Akun Anda belum memiliki akses ke sesi ujian ini. Coba masuk kembali dari awal.";
  }
  return "Ujian belum dapat dimulai saat ini. Muat ulang halaman atau hubungi guru Anda.";
}

export function ExamSkeleton() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 animate-pulse rounded-xl bg-slate-200" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200" />
              <div className="h-2.5 w-24 animate-pulse rounded bg-slate-100" />
            </div>
          </div>
          <div className="h-9 w-28 animate-pulse rounded-lg bg-slate-100" />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="h-[430px] animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]" />
          <div className="hidden h-80 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0] lg:block" />
        </div>
      </main>
    </div>
  );
}

interface NavigationPanelProps {
  questions: QuestionPublic[];
  answers: Record<string, string>;
  doubtFlags: string[];
  currentIndex: number;
  answeredCount: number;
  doubtCount: number;
  onSelect: (index: number) => void;
  onFinish: () => void;
}

function ExamNavigationPanel({
  questions,
  answers,
  doubtFlags,
  currentIndex,
  answeredCount,
  doubtCount,
  onSelect,
  onFinish,
}: NavigationPanelProps) {
  const total = questions.length;
  const progressPercent = total > 0 ? (answeredCount / total) * 100 : 0;

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#64748B]">Progres</p>
        <p className="text-xs font-bold text-[#0F172A] tabular-nums">
          {answeredCount} / {total} terjawab
        </p>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-[#059669] transition-all duration-200"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="mt-4 grid grid-cols-5 gap-2">
        {questions.map((question, index) => {
          const isAnswered = Boolean(answers[question.id]);
          const isDoubt = doubtFlags.includes(question.id);
          const isCurrent = index === currentIndex;

          let stateClass =
            "border-[#E2E8F0] bg-white text-[#334155] shadow-[0_3px_0_0_#CBD5E1] hover:bg-slate-50";
          if (isDoubt) {
            stateClass =
              "border-[#B45309] bg-[#D97706] text-white shadow-[0_3px_0_0_#B45309] hover:bg-[#B45309]";
          } else if (isAnswered) {
            stateClass =
              "border-[#047857] bg-[#059669] text-white shadow-[0_3px_0_0_#047857] hover:bg-[#047857]";
          }

          return (
            <button
              key={question.id}
              type="button"
              onClick={() => onSelect(index)}
              aria-label={`Soal nomor ${index + 1}${
                isDoubt
                  ? ", ragu-ragu"
                  : isAnswered
                    ? ", sudah dijawab"
                    : ", belum dijawab"
              }`}
              aria-current={isCurrent ? "true" : undefined}
              className={`flex h-11 w-full select-none items-center justify-center rounded-xl border text-sm font-bold tabular-nums transition-all duration-75 active:translate-y-[3px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${stateClass} ${
                isCurrent ? "ring-2 ring-blue-600 ring-offset-2" : ""
              }`}
            >
              {index + 1}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[11px] font-medium text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-[4px] border-2 border-[#CBD5E1] bg-white" />
          Belum
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-[4px] border-2 border-[#047857] bg-[#059669]" />
          Dijawab
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-[4px] border-2 border-[#B45309] bg-[#D97706]" />
          Ragu-ragu
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-[4px] border-2 border-blue-600 bg-white ring-2 ring-blue-600/25 ring-offset-1" />
          Aktif
        </span>
      </div>

      <div className="mt-5 border-t border-[#E2E8F0] pt-4">
        <p className="text-xs leading-relaxed text-[#64748B]">
          <span className="font-bold text-[#0F172A] tabular-nums">
            {doubtCount}
          </span>{" "}
          ragu-ragu •{" "}
          <span className="font-bold text-[#0F172A] tabular-nums">
            {total - answeredCount}
          </span>{" "}
          belum dijawab
        </p>
        <TactileButton
          variant="success"
          size="md"
          fullWidth
          onClick={onFinish}
          className="mt-3"
        >
          Selesai &amp; Kumpulkan
        </TactileButton>
      </div>
    </div>
  );
}

export default function ExamClient({ sessionId }: { sessionId: string }) {
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [session, setSession] = useState<ExamSession | null>(null);
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  const [questions, setQuestions] = useState<QuestionPublic[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [doubtFlags, setDoubtFlags] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [result, setResult] = useState<ExamAttempt | null>(null);
  const [totalQuestions, setTotalQuestions] = useState<number | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewLoaded, setReviewLoaded] = useState(false);
  const [reviewItems, setReviewItems] = useState<AttemptReviewItem[]>([]);

  const answersRef = useRef<Record<string, string>>({});
  const doubtFlagsRef = useRef<string[]>([]);
  const dirtyRef = useRef(false);
  const revisionRef = useRef(0);
  const attemptIdRef = useRef<string | null>(null);
  const attemptRef = useRef<ExamAttempt | null>(null);
  const syncingRef = useRef(false);
  const submittedRef = useRef(false);
  const autoSubmitRef = useRef(false);
  const submittingRef = useRef(false);
  const userIdRef = useRef("");

  const persistDraft = useCallback(() => {
    if (!userIdRef.current || submittedRef.current) return;
    const draft: ExamDraft = {
      answers: answersRef.current,
      doubtFlags: doubtFlagsRef.current,
      updatedAt: Date.now(),
    };
    safeStorageSet(
      `cbt_draft_${sessionId}_${userIdRef.current}`,
      JSON.stringify(draft)
    );
  }, [sessionId]);

  const syncNow = useCallback(async () => {
    const attemptId = attemptIdRef.current;
    if (
      !attemptId ||
      submittedRef.current ||
      syncingRef.current ||
      !dirtyRef.current
    ) {
      return;
    }

    syncingRef.current = true;
    setSyncing(true);
    setSyncError(null);

    const revisionAtStart = revisionRef.current;
    const snapshotAnswers = answersRef.current;
    const snapshotDoubtFlags = doubtFlagsRef.current;

    try {
      const { data, error } = await supabase.rpc("save_exam_progress", {
        p_attempt_id: attemptId,
        p_answers: snapshotAnswers,
        p_doubt_flags: snapshotDoubtFlags,
      });

      if (error) throw error;
      if (submittedRef.current) return;

      setLastSyncedAt(parseRpcTimestamp(data));
      if (revisionRef.current === revisionAtStart) {
        dirtyRef.current = false;
        setDirty(false);
      } else {
        dirtyRef.current = true;
        setDirty(true);
      }
    } catch {
      if (!submittedRef.current) {
        setSyncError("Gagal sinkron");
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  const submitExam = useCallback(
    async (auto: boolean) => {
      const attemptId = attemptIdRef.current;
      if (!attemptId || submittedRef.current || submittingRef.current) return;

      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);

      const payloadAnswers = answersRef.current;
      const payloadDoubtFlags = doubtFlagsRef.current;

      try {
        const { data: submitData, error: submitRpcError } = await supabase.rpc(
          "submit_exam_attempt",
          {
            p_attempt_id: attemptId,
            p_answers: payloadAnswers,
            p_doubt_flags: payloadDoubtFlags,
          }
        );

        if (submitRpcError) throw submitRpcError;

        const { data: updatedData, error: updatedError } = await supabase
          .from("exam_attempts")
          .select("*")
          .eq("id", attemptId)
          .maybeSingle();

        const refreshed =
          !updatedError && updatedData ? (updatedData as ExamAttempt) : null;
        const rpcAttempt = extractAttempt(submitData);
        const base = attemptRef.current;
        const fallback: ExamAttempt = {
          id: attemptId,
          session_id: base?.session_id ?? sessionId,
          student_id: base?.student_id ?? userIdRef.current,
          answers: payloadAnswers,
          doubt_flags: payloadDoubtFlags,
          score: base?.score ?? 0,
          correct_count: base?.correct_count ?? 0,
          wrong_count: base?.wrong_count ?? 0,
          started_at: base?.started_at ?? new Date().toISOString(),
          submitted_at: new Date().toISOString(),
        };

        const finalAttempt = refreshed ?? (rpcAttempt?.id ? rpcAttempt : null) ?? fallback;

        submittedRef.current = true;
        autoSubmitRef.current = true;
        dirtyRef.current = false;
        setDirty(false);
        setSyncError(null);
        setLastSyncedAt(null);
        safeStorageRemove(`cbt_draft_${sessionId}_${userIdRef.current}`);
        setShowConfirm(false);
        setSubmitError(null);
        setResult(finalAttempt);
        setAttempt(finalAttempt);
        attemptRef.current = finalAttempt;
        setPhase("result");
      } catch {
        if (auto) {
          setSubmitError(
            "Waktu habis, tetapi jawaban gagal dikumpulkan. Periksa koneksi internet lalu coba kumpulkan lagi."
          );
          setShowConfirm(true);
        } else {
          setSubmitError(
            "Jawaban gagal dikumpulkan. Periksa koneksi internet Anda lalu coba lagi."
          );
        }
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [sessionId]
  );

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setPhase("loading");
      setErrorMessage(null);
      setSession(null);
      setAttempt(null);
      setResult(null);
      setQuestions([]);
      setAnswers({});
      setDoubtFlags([]);
      setDirty(false);
      setSyncing(false);
      setLastSyncedAt(null);
      setSyncError(null);
      setRemainingSeconds(0);
      setShowConfirm(false);
      setSubmitError(null);
      setNavOpen(false);
      setTotalQuestions(null);
      setCurrentIndex(0);

      answersRef.current = {};
      doubtFlagsRef.current = [];
      dirtyRef.current = false;
      revisionRef.current = 0;
      attemptIdRef.current = null;
      attemptRef.current = null;
      syncingRef.current = false;
      submittedRef.current = false;
      autoSubmitRef.current = false;
      submittingRef.current = false;

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (cancelled) return;
        if (authError || !user) {
          router.replace("/");
          return;
        }

        const { data: roleData, error: roleError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();

        if (cancelled) return;
        if (
          roleError ||
          !roleData ||
          (roleData as { role: string }).role !== "siswa"
        ) {
          router.replace("/");
          return;
        }

        userIdRef.current = user.id;
        const draftKey = `cbt_draft_${sessionId}_${user.id}`;

        const { data: sessionData, error: sessionError } = await supabase
          .from("exam_sessions")
          .select("*, subjects(*)")
          .eq("id", sessionId)
          .maybeSingle();

        if (cancelled) return;
        if (sessionError || !sessionData) {
          setErrorMessage(
            sessionError
              ? "Sesi ujian gagal dimuat. Periksa koneksi internet Anda lalu coba lagi."
              : "Sesi ujian tidak ditemukan. Kembali ke dashboard untuk memilih sesi yang tersedia."
          );
          setPhase("error");
          return;
        }

        setSession(sessionData as ExamSession);

        const { data: startData, error: startError } = await supabase.rpc(
          "start_exam_attempt",
          { p_session_id: sessionId }
        );

        if (cancelled) return;
        if (startError) {
          setErrorMessage(mapStartError(startError.message));
          setPhase("error");
          return;
        }

        const rawAttempt = extractAttempt(startData);
        if (!rawAttempt) {
          setErrorMessage(
            "Sesi ujian belum dapat dimulai. Coba beberapa saat lagi atau hubungi guru Anda."
          );
          setPhase("error");
          return;
        }

        const startedMs = Date.parse(rawAttempt.started_at);
        const attemptRow: ExamAttempt = {
          ...rawAttempt,
          answers: normalizeAnswers(rawAttempt.answers),
          doubt_flags: normalizeDoubtFlags(rawAttempt.doubt_flags),
          started_at: Number.isFinite(startedMs)
            ? rawAttempt.started_at
            : new Date().toISOString(),
        };

        attemptIdRef.current = attemptRow.id;
        attemptRef.current = attemptRow;
        setAttempt(attemptRow);

        if (attemptRow.submitted_at) {
          submittedRef.current = true;
          safeStorageRemove(draftKey);
          setResult(attemptRow);
          setPhase("result");

          try {
            const { data: countData, error: countError } = await supabase.rpc(
              "get_exam_questions",
              { p_session_id: sessionId }
            );
            if (!cancelled && !countError && Array.isArray(countData)) {
              setTotalQuestions(countData.length);
            }
          } catch {
            // Ringkasan hasil tetap tampil tanpa jumlah soal.
          }
          return;
        }

        const { data: questionsData, error: questionsError } =
          await supabase.rpc("get_exam_questions", {
            p_session_id: sessionId,
          });

        if (cancelled) return;
        if (questionsError) {
          setErrorMessage(
            "Soal ujian gagal dimuat. Periksa koneksi internet Anda lalu muat ulang halaman."
          );
          setPhase("error");
          return;
        }

        const loadedQuestions = Array.isArray(questionsData)
          ? (questionsData as QuestionPublic[])
          : [];

        if (loadedQuestions.length === 0) {
          setErrorMessage(
            "Belum ada soal pada sesi ini. Hubungi guru atau admin sekolah."
          );
          setPhase("error");
          return;
        }

        const normalizedQuestions = loadedQuestions.map((question) => ({
          ...question,
          options: Array.isArray(question.options) ? question.options : [],
        }));

        setQuestions(normalizedQuestions);
        setTotalQuestions(normalizedQuestions.length);

        const validIds = new Set(normalizedQuestions.map((q) => q.id));
        const rawServerAnswers = normalizeAnswers(attemptRow.answers);
        const serverAnswers: Record<string, string> = {};
        for (const [questionId, value] of Object.entries(rawServerAnswers)) {
          if (validIds.has(questionId)) serverAnswers[questionId] = value;
        }
        const serverDoubts = normalizeDoubtFlags(
          attemptRow.doubt_flags
        ).filter((id) => validIds.has(id));

        let mergedAnswers = serverAnswers;
        let mergedDoubts = serverDoubts;
        let nextDirty = false;

        const draft = readDraft(draftKey);
        if (draft) {
          const draftAnswers = normalizeAnswers(draft.answers);
          const draftDoubts = normalizeDoubtFlags(draft.doubtFlags).filter(
            (id) => validIds.has(id)
          );

          const combinedAnswers: Record<string, string> = {};
          for (const [questionId, value] of Object.entries({
            ...serverAnswers,
            ...draftAnswers,
          })) {
            if (validIds.has(questionId)) combinedAnswers[questionId] = value;
          }

          mergedAnswers = combinedAnswers;
          mergedDoubts = draftDoubts;
          nextDirty =
            !areAnswersEqual(mergedAnswers, serverAnswers) ||
            !areFlagsEqual(mergedDoubts, serverDoubts);
        }

        answersRef.current = mergedAnswers;
        doubtFlagsRef.current = mergedDoubts;
        dirtyRef.current = nextDirty;
        revisionRef.current = 0;
        setAnswers(mergedAnswers);
        setDoubtFlags(mergedDoubts);
        setDirty(nextDirty);

        if (nextDirty) {
          safeStorageSet(
            draftKey,
            JSON.stringify({
              answers: mergedAnswers,
              doubtFlags: mergedDoubts,
              updatedAt: draft?.updatedAt ?? Date.now(),
            } satisfies ExamDraft)
          );
        }

        setCurrentIndex(0);
        setPhase("exam");
      } catch {
        if (cancelled) return;
        setErrorMessage(
          "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi."
        );
        setPhase("error");
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [router, sessionId]);

  useEffect(() => {
    if (phase !== "exam" || !session || !attempt) return;

    const startedMs = new Date(attempt.started_at).getTime();
    const deadline =
      startedMs + Number(session.duration_minutes || 0) * 60_000;

    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((deadline - Date.now()) / 1000)
      );
      setRemainingSeconds(remaining);

      if (
        remaining <= 0 &&
        !submittedRef.current &&
        !autoSubmitRef.current
      ) {
        autoSubmitRef.current = true;
        void submitExam(true);
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [phase, session, attempt, submitExam]);

  useEffect(() => {
    if (phase !== "exam") return;

    const intervalId = window.setInterval(() => {
      if (dirtyRef.current && !submittedRef.current) {
        void syncNow();
      }
    }, 30_000);

    return () => window.clearInterval(intervalId);
  }, [phase, syncNow]);

  const answeredCount = useMemo(
    () =>
      questions.reduce(
        (count, question) => (answers[question.id] ? count + 1 : count),
        0
      ),
    [questions, answers]
  );

  const doubtCount = useMemo(() => {
    const questionIds = new Set(questions.map((question) => question.id));
    return doubtFlags.filter((id) => questionIds.has(id)).length;
  }, [questions, doubtFlags]);

  function handleSelectOption(questionId: string, optionKey: string) {
    if (submittedRef.current) return;
    const nextAnswers = {
      ...answersRef.current,
      [questionId]: optionKey,
    };
    answersRef.current = nextAnswers;
    revisionRef.current += 1;
    dirtyRef.current = true;
    setAnswers(nextAnswers);
    setDirty(true);
    setSyncError(null);
    persistDraft();
  }

  function handleToggleDoubt(questionId: string) {
    if (submittedRef.current) return;
    const current = doubtFlagsRef.current;
    const nextFlags = current.includes(questionId)
      ? current.filter((id) => id !== questionId)
      : [...current, questionId];
    doubtFlagsRef.current = nextFlags;
    revisionRef.current += 1;
    dirtyRef.current = true;
    setDoubtFlags(nextFlags);
    setDirty(true);
    setSyncError(null);
    persistDraft();
  }

  function handleSyncClick() {
    if (syncing || submittedRef.current || !dirtyRef.current) return;
    void syncNow();
  }

  function handleCloseConfirm() {
    if (submitting) return;
    setShowConfirm(false);
    setSubmitError(null);
  }

  function handleOpenConfirm() {
    setNavOpen(false);
    setSubmitError(null);
    setShowConfirm(true);
  }

  async function loadAttemptReview() {
    if (reviewLoading) return;
    setReviewLoading(true);
    setReviewError(null);
    try {
      const { data, error } = await supabase.rpc("get_attempt_review", {
        p_session_id: sessionId,
      });
      if (error) {
        setReviewError(
          `Pembahasan gagal dimuat: ${error.message || "pastikan fungsi get_attempt_review tersedia di Supabase."}`
        );
        return;
      }
      const items = Array.isArray(data) ? (data as AttemptReviewItem[]) : [];
      setReviewItems(items);
      setReviewLoaded(true);
    } catch {
      setReviewError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setReviewLoading(false);
    }
  }

  async function handleToggleReview() {
    if (reviewOpen) {
      setReviewOpen(false);
      return;
    }
    setReviewOpen(true);
    if (!reviewLoaded) {
      await loadAttemptReview();
    }
  }

  if (phase === "loading") {
    return <ExamSkeleton />;
  }

  if (phase === "error") {
    return (
      <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
        <header className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]">
              <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="text-base font-extrabold tracking-tight text-[#0F172A]">
              TKA SD CBT
            </span>
          </div>
        </header>
        <main className="flex flex-1 items-center justify-center px-4 py-10">
          <TactileCard className="w-full max-w-md p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 shadow-[0_3px_0_0_#FECACA]">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold tracking-tight text-[#0F172A]">
              Ujian belum dapat dibuka
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              {errorMessage ??
                "Terjadi kendala saat menyiapkan ujian. Silakan coba lagi."}
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <TactileButton
                variant="neutral"
                size="md"
                onClick={() => window.location.reload()}
                className="w-full sm:w-auto"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Coba Lagi
              </TactileButton>
              <Link
                href="/dashboard/siswa"
                className={`${LINK_PRIMARY} h-11 w-full sm:w-auto`}
              >
                Kembali ke Dashboard
              </Link>
            </div>
          </TactileCard>
        </main>
      </div>
    );
  }

  if (phase === "result") {
    const resultAttempt = result ?? attempt;

    if (!resultAttempt) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4">
          <TactileCard className="w-full max-w-md p-6 text-center">
            <p className="text-sm font-semibold text-[#475569]">
              Hasil ujian tidak tersedia. Kembali ke dashboard untuk melihat
              data terbaru.
            </p>
            <Link
              href="/dashboard/siswa"
              className={`${LINK_PRIMARY} mt-4`}
            >
              Kembali ke Dashboard
            </Link>
          </TactileCard>
        </div>
      );
    }

    const subject = getSubject(session?.subjects);
    const correct = Math.max(
      0,
      Number(resultAttempt.correct_count) || 0
    );
    const wrong = Math.max(0, Number(resultAttempt.wrong_count) || 0);
    const unanswered =
      totalQuestions === null
        ? null
        : Math.max(0, totalQuestions - correct - wrong);

    return (
      <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
        <header className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]">
                <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="leading-none">
                <p className="text-base font-extrabold tracking-tight text-[#0F172A]">
                  TKA SD CBT
                </p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Hasil Ujian
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Ujian Selesai
            </span>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center gap-4 px-4 py-8 sm:px-6">
          <TactileCard className="w-full p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#059669] text-white shadow-[0_3px_0_0_#047857]">
              <Trophy className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-4 text-xs font-bold uppercase tracking-wide text-[#64748B]">
              Skor Akhir
            </p>
            <p className="mt-1 text-5xl font-extrabold leading-none tracking-tight text-[#0F172A] tabular-nums sm:text-6xl">
              {formatScore(resultAttempt.score)}
            </p>
            <h1 className="mt-4 text-lg font-extrabold tracking-tight text-[#0F172A]">
              {subject?.name ?? "Try Out TKA SD"}
              {session ? (
                <span className="font-semibold text-[#64748B] tabular-nums">
                  {" "}
                  • Sesi {session.session_number}
                </span>
              ) : null}
            </h1>
            {session?.title ? (
              <p className="mt-1 text-sm text-[#64748B]">{session.title}</p>
            ) : null}

            <div className="mt-6 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3">
                <CheckCircle2
                  className="mx-auto h-4 w-4 text-[#059669]"
                  aria-hidden="true"
                />
                <p className="mt-1 text-xl font-extrabold text-[#065F46] tabular-nums">
                  {correct}
                </p>
                <p className="text-[11px] font-bold text-emerald-700">Benar</p>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-3">
                <CircleX
                  className="mx-auto h-4 w-4 text-red-600"
                  aria-hidden="true"
                />
                <p className="mt-1 text-xl font-extrabold text-red-700 tabular-nums">
                  {wrong}
                </p>
                <p className="text-[11px] font-bold text-red-600">Salah</p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-3">
                <CircleHelp
                  className="mx-auto h-4 w-4 text-[#64748B]"
                  aria-hidden="true"
                />
                <p className="mt-1 text-xl font-extrabold text-[#334155] tabular-nums">
                  {unanswered === null ? "—" : unanswered}
                </p>
                <p className="text-[11px] font-bold text-[#64748B]">
                  Tidak Dijawab
                </p>
              </div>
            </div>

            <Link
              href="/dashboard/siswa"
              className={`${LINK_PRIMARY} mt-6`}
            >
              Kembali ke Dashboard
            </Link>
          </TactileCard>

          <TactileButton
            variant="neutral"
            size="md"
            onClick={() => void handleToggleReview()}
            aria-expanded={reviewOpen}
            className="w-full sm:w-auto"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            {reviewOpen ? "Tutup Pembahasan" : "Lihat Pembahasan"}
          </TactileButton>

          {reviewOpen ? (
            <TactileCard className="w-full p-4 text-left sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#2563EB] shadow-[0_2px_0_0_#E2E8F0]">
                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                      Pembahasan Soal
                    </h2>
                    <p className="text-[11px] text-[#64748B]">
                      Tinjau jawabanmu dan pelajari langkah penyelesaiannya.
                    </p>
                  </div>
                </div>
                {reviewLoaded && reviewItems.length > 0 ? (
                  <span className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
                    {reviewItems.length} soal
                  </span>
                ) : null}
              </div>

              {reviewLoading ? (
                <div className="mt-4 space-y-3">
                  {[0, 1, 2].map((item) => (
                    <div
                      key={item}
                      className="animate-pulse rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                    >
                      <div className="h-3 w-24 rounded bg-slate-200" />
                      <div className="mt-3 h-4 w-full rounded bg-slate-200" />
                      <div className="mt-2 h-4 w-2/3 rounded bg-slate-200" />
                    </div>
                  ))}
                </div>
              ) : reviewError ? (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
                  <div className="flex items-start gap-2 text-xs leading-relaxed text-red-700">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{reviewError}</span>
                  </div>
                  <TactileButton
                    variant="neutral"
                    size="sm"
                    onClick={() => void loadAttemptReview()}
                    className="mt-3"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Coba Lagi
                  </TactileButton>
                </div>
              ) : reviewItems.length === 0 ? (
                <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 text-center text-xs text-[#64748B]">
                  Belum ada pembahasan soal untuk ditampilkan.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {reviewItems.map((item, index) => {
                    const options = Array.isArray(item.options)
                      ? item.options
                      : [];
                    const correctKey = String(item.correct_key ?? "")
                      .trim()
                      .toUpperCase();
                    const studentAnswer = item.student_answer
                      ? String(item.student_answer).trim().toUpperCase()
                      : null;
                    const isCorrect =
                      studentAnswer !== null &&
                      (Boolean(item.is_correct) ||
                        studentAnswer === correctKey);

                    return (
                      <div
                        key={item.question_id || `review-${index}`}
                        className="rounded-xl border border-[#E2E8F0] bg-white p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 text-xs font-extrabold text-[#334155] tabular-nums">
                              Soal {index + 1}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                studentAnswer === null
                                  ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                                  : isCorrect
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-red-200 bg-red-50 text-red-700"
                              }`}
                            >
                              {studentAnswer === null
                                ? "Tidak Dijawab"
                                : isCorrect
                                  ? "Benar"
                                  : "Salah"}
                            </span>
                          </div>
                          <span className="text-[11px] text-[#64748B]">
                            Jawabanmu:{" "}
                            <span
                              className={`font-bold tabular-nums ${
                                studentAnswer === null
                                  ? "text-[#64748B]"
                                  : isCorrect
                                    ? "text-emerald-700"
                                    : "text-red-700"
                              }`}
                            >
                              {studentAnswer ?? "—"}
                            </span>{" "}
                            · Kunci:{" "}
                            <span className="font-bold text-emerald-700 tabular-nums">
                              {correctKey || "—"}
                            </span>
                          </span>
                        </div>

                        <p className="mt-3 whitespace-pre-wrap text-sm font-bold leading-relaxed text-[#0F172A]">
                          {item.question_text}
                        </p>

                        {item.image_url ? (
                          <div className="mt-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.image_url}
                              alt={`Gambar soal nomor ${index + 1}`}
                              loading="lazy"
                              className="max-h-56 w-auto max-w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] object-contain"
                            />
                          </div>
                        ) : null}

                        {options.length > 0 ? (
                          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                            {options.map((option) => {
                              const optionKey = String(option.key ?? "")
                                .trim()
                                .toUpperCase();
                              const isKey = optionKey === correctKey;
                              const isStudentOption =
                                optionKey === studentAnswer;
                              const toneClass = isKey
                                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                                : isStudentOption
                                  ? "border-red-200 bg-red-50 text-red-800"
                                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]";
                              const badgeClass = isKey
                                ? "bg-emerald-600 text-white"
                                : isStudentOption
                                  ? "bg-red-600 text-white"
                                  : "border border-[#E2E8F0] bg-white text-[#475569]";

                              return (
                                <div
                                  key={optionKey || option.text}
                                  className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs leading-relaxed ${toneClass}`}
                                >
                                  <span
                                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold ${badgeClass}`}
                                  >
                                    {optionKey || "-"}
                                  </span>
                                  <span className="min-w-0 flex-1 break-words">
                                    {option.text || "-"}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1">
                                    {isStudentOption ? (
                                      <span
                                        className={`rounded-md border bg-white px-1.5 py-0.5 text-[10px] font-bold ${
                                          isKey
                                            ? "border-emerald-300 text-emerald-700"
                                            : "border-red-300 text-red-700"
                                        }`}
                                      >
                                        Jawabanmu
                                      </span>
                                    ) : null}
                                    {isKey && !isStudentOption ? (
                                      <span className="rounded-md border border-emerald-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                        Kunci
                                      </span>
                                    ) : null}
                                    {isKey ? (
                                      <CheckCircle2
                                        className="h-3.5 w-3.5 text-emerald-700"
                                        aria-hidden="true"
                                      />
                                    ) : isStudentOption ? (
                                      <CircleX
                                        className="h-3.5 w-3.5 text-red-600"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}

                        <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs leading-relaxed text-[#475569]">
                          <p className="font-bold text-[#334155]">Pembahasan</p>
                          <p className="mt-0.5 whitespace-pre-line">
                            {item.explanation?.trim()
                              ? item.explanation
                              : "Pembahasan belum ditambahkan oleh guru."}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TactileCard>
          ) : null}
        </main>
      </div>
    );
  }

  if (!session || !attempt) {
    return <ExamSkeleton />;
  }

  const currentQuestion = questions[currentIndex];
  if (!currentQuestion) {
    return <ExamSkeleton />;
  }

  const subject = getSubject(session.subjects);
  const selectedOption = answers[currentQuestion.id];
  const isDoubt = doubtFlags.includes(currentQuestion.id);
  const isLastQuestion = currentIndex >= questions.length - 1;

  let syncLabel = "Tersimpan lokal";
  if (syncing) {
    syncLabel = "Menyinkronkan...";
  } else if (syncError && dirty) {
    syncLabel = "Gagal sinkron • Coba lagi";
  } else if (dirty) {
    syncLabel = "Tersimpan lokal • Belum sinkron";
  } else if (lastSyncedAt) {
    syncLabel = `Tersinkron ke server • ${formatTimeOfDay(lastSyncedAt)}`;
  }

  const syncTone = syncing
    ? "border-[#E2E8F0] bg-white text-[#475569]"
    : dirty
      ? syncError
        ? "border-red-200 bg-red-50 text-red-700 shadow-[0_2px_0_0_#FECACA]"
        : "border-amber-200 bg-amber-50 text-amber-800 shadow-[0_2px_0_0_#FDE68A]"
      : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]";

  const timerTone =
    remainingSeconds <= 60
      ? "border-red-200 bg-red-50 text-red-700 shadow-[0_2px_0_0_#FECACA]"
      : remainingSeconds <= 300
        ? "border-amber-200 bg-amber-50 text-amber-800 shadow-[0_2px_0_0_#FDE68A]"
        : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] shadow-[0_2px_0_0_#E2E8F0]";

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]">
              <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-extrabold tracking-tight text-[#0F172A]">
                {subject?.name ?? "Try Out TKA SD"}
                <span className="font-semibold text-[#64748B] tabular-nums">
                  {" "}
                  • Sesi {session.session_number}
                </span>
              </p>
              <p className="truncate text-[11px] text-[#64748B]">
                {session.title || "Mode fokus ujian"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleSyncClick}
              disabled={syncing || !dirty}
              title={
                dirty && !syncing
                  ? "Klik untuk sinkronkan ke server sekarang"
                  : undefined
              }
              className={`inline-flex h-9 select-none items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-all duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 disabled:cursor-default ${syncTone} ${
                dirty && !syncing
                  ? "active:translate-y-[2px] active:shadow-none"
                  : ""
              }`}
            >
              {syncing ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : syncError && dirty ? (
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : dirty ? (
                <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
              ) : lastSyncedAt ? (
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="tabular-nums" aria-live="polite">
                {syncLabel}
              </span>
            </button>

            <span
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold tabular-nums ${timerTone}`}
              aria-label={`Sisa waktu ${formatRemaining(remainingSeconds)}`}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {formatRemaining(remainingSeconds)}
            </span>

            <button
              type="button"
              onClick={() => setNavOpen(true)}
              className="inline-flex h-9 select-none items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#334155] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 lg:hidden"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Navigasi
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-5">
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            <TactileCard className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-4 py-2.5 sm:px-6">
                <span className="inline-flex items-center rounded-md bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#1D4ED8] tabular-nums">
                  Soal {currentIndex + 1} / {questions.length}
                </span>
                {translateDifficulty(currentQuestion.difficulty) ? (
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    {translateDifficulty(currentQuestion.difficulty)}
                  </span>
                ) : null}
              </div>

              <div className="px-4 py-5 sm:px-6 sm:py-6">
                <p className="whitespace-pre-wrap text-[15px] font-semibold leading-relaxed text-[#0F172A] sm:text-[17px]">
                  {currentQuestion.question_text}
                </p>

                {currentQuestion.image_url ? (
                  <div className="mt-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentQuestion.image_url}
                      alt={`Gambar soal nomor ${currentIndex + 1}`}
                      loading="lazy"
                      className="max-h-64 w-auto max-w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
                    />
                  </div>
                ) : null}

                <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                  {currentQuestion.options.map((option) => {
                    const isSelected = selectedOption === option.key;
                    const optionClass = isSelected
                      ? "border-[#2563EB] bg-[#EFF6FF] text-[#1E3A8A] shadow-[0_4px_0_0_#1E40AF]"
                      : "border-slate-300 bg-white text-[#0F172A] shadow-[0_4px_0_0_#CBD5E1] hover:border-[#93C5FD] hover:bg-[#F8FAFC]";
                    const badgeClass = isSelected
                      ? "border-[#1E40AF] bg-[#2563EB] text-white"
                      : "border-slate-300 bg-slate-100 text-slate-700 group-hover:border-[#93C5FD] group-hover:bg-[#DBEAFE] group-hover:text-[#1D4ED8]";

                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() =>
                          handleSelectOption(currentQuestion.id, option.key)
                        }
                        aria-pressed={isSelected}
                        className={`group flex w-full select-none items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-all duration-75 active:translate-y-[4px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 ${optionClass}`}
                      >
                        <span
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-sm font-bold tabular-nums transition-colors ${badgeClass}`}
                        >
                          {option.key}
                        </span>
                        <span className="leading-relaxed">{option.text}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <TactileButton
                    variant={isDoubt ? "warning" : "neutral"}
                    size="md"
                    onClick={() => handleToggleDoubt(currentQuestion.id)}
                    aria-pressed={isDoubt}
                    className="w-auto self-start sm:self-auto"
                  >
                    <Flag className="h-4 w-4" aria-hidden="true" />
                    Ragu-ragu
                  </TactileButton>

                  <div className="flex w-full items-center gap-2.5 sm:w-auto">
                    <TactileButton
                      variant="neutral"
                      size="md"
                      onClick={() => setCurrentIndex((index) => index - 1)}
                      disabled={currentIndex === 0}
                      className="flex-1 sm:flex-none"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      Sebelumnya
                    </TactileButton>
                    {isLastQuestion ? (
                      <TactileButton
                        variant="success"
                        size="md"
                        onClick={handleOpenConfirm}
                        className="flex-1 sm:flex-none"
                      >
                        Selesai &amp; Kumpulkan
                      </TactileButton>
                    ) : (
                      <TactileButton
                        variant="primary"
                        size="md"
                        onClick={() =>
                          setCurrentIndex((index) =>
                            Math.min(questions.length - 1, index + 1)
                          )
                        }
                        className="flex-1 sm:flex-none"
                      >
                        Berikutnya
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </TactileButton>
                    )}
                  </div>
                </div>
              </div>
            </TactileCard>
          </div>

          <aside className="hidden lg:sticky lg:top-20 lg:block lg:self-start">
            <TactileCard className="p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-extrabold tracking-tight text-[#0F172A]">
                Navigasi Soal
              </h2>
              <ExamNavigationPanel
                questions={questions}
                answers={answers}
                doubtFlags={doubtFlags}
                currentIndex={currentIndex}
                answeredCount={answeredCount}
                doubtCount={doubtCount}
                onSelect={setCurrentIndex}
                onFinish={handleOpenConfirm}
              />
            </TactileCard>
          </aside>
        </div>
      </main>

      {navOpen ? (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigasi soal"
        >
          <button
            type="button"
            aria-label="Tutup navigasi soal"
            onClick={() => setNavOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-slate-900/30"
          />
          <div className="absolute inset-y-0 right-0 flex w-[min(88vw,340px)] flex-col border-l border-[#E2E8F0] bg-white">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
              <p className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                Navigasi Soal
              </p>
              <button
                type="button"
                onClick={() => setNavOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <ExamNavigationPanel
                questions={questions}
                answers={answers}
                doubtFlags={doubtFlags}
                currentIndex={currentIndex}
                answeredCount={answeredCount}
                doubtCount={doubtCount}
                onSelect={(index) => {
                  setCurrentIndex(index);
                  setNavOpen(false);
                }}
                onFinish={handleOpenConfirm}
              />
            </div>
          </div>
        </div>
      ) : null}

      {showConfirm ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
        >
          <button
            type="button"
            aria-label="Tutup dialog konfirmasi"
            onClick={handleCloseConfirm}
            disabled={submitting}
            className="absolute inset-0 h-full w-full cursor-default bg-slate-900/40 disabled:cursor-default"
          />
          <TactileCard className="relative z-10 max-h-[90vh] w-full max-w-md overflow-y-auto p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="confirm-submit-title"
                  className="text-lg font-extrabold tracking-tight text-[#0F172A]"
                >
                  Kumpulkan ujian sekarang?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#475569]">
                  Periksa ringkasan jawaban Anda sebelum mengumpulkan.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseConfirm}
                disabled={submitting}
                aria-label="Tutup"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-3 text-center">
                <p className="text-2xl font-extrabold text-[#065F46] tabular-nums">
                  {answeredCount}
                </p>
                <p className="mt-0.5 text-[11px] font-bold text-emerald-700">
                  Terjawab
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-3 text-center">
                <p className="text-2xl font-extrabold text-amber-800 tabular-nums">
                  {doubtCount}
                </p>
                <p className="mt-0.5 text-[11px] font-bold text-amber-700">
                  Ragu-ragu
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-3 text-center">
                <p className="text-2xl font-extrabold text-[#334155] tabular-nums">
                  {questions.length - answeredCount}
                </p>
                <p className="mt-0.5 text-[11px] font-bold text-[#64748B]">
                  Belum dijawab
                </p>
              </div>
            </div>

            {submitError ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700 sm:text-sm"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{submitError}</span>
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <TactileButton
                variant="neutral"
                size="md"
                onClick={handleCloseConfirm}
                disabled={submitting}
                className="w-full sm:w-auto"
              >
                Batal
              </TactileButton>
              <TactileButton
                variant="success"
                size="md"
                onClick={() => void submitExam(false)}
                loading={submitting}
                className="w-full sm:w-auto"
              >
                Ya, Kumpulkan Ujian
              </TactileButton>
            </div>
          </TactileCard>
        </div>
      ) : null}
    </div>
  );
}
