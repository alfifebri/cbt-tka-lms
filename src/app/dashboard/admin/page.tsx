"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  LayoutDashboard,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import OverviewTab from "@/components/admin/OverviewTab";
import SessionsTab from "@/components/admin/SessionsTab";
import ParticipantsTab from "@/components/admin/ParticipantsTab";
import ReportsTab from "@/components/admin/ReportsTab";
import {
  getInitials,
  type AdminTabKey,
  type AdminToastState,
  type NotifyAdmin,
} from "@/components/admin/admin-utils";
import { supabase } from "@/lib/supabase";
import type {
  ExamAttempt,
  ExamSession,
  Profile,
  School,
  Subject,
} from "@/types/database";

const TAB_ITEMS = [
  { key: "ringkasan", label: "Ringkasan", Icon: LayoutDashboard },
  { key: "sesi", label: "Sesi & Kloter", Icon: CalendarDays },
  { key: "peserta", label: "Peserta & Sekolah", Icon: Users },
  { key: "rekap", label: "Rekap & Ekspor", Icon: FileSpreadsheet },
] as const;

export default function AdminDashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adminProfile, setAdminProfile] = useState<Profile | null>(null);
  const [adminEmail, setAdminEmail] = useState("");
  const [schools, setSchools] = useState<School[]>([]);
  const [students, setStudents] = useState<Profile[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [questionCount, setQuestionCount] = useState(0);
  const [activeTab, setActiveTab] = useState<AdminTabKey>("ringkasan");
  const [toast, setToast] = useState<AdminToastState | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const toastTimer = useRef<number | null>(null);

  const notify = useCallback<NotifyAdmin>((type, message) => {
    setToast({ type, message });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const loadData = useCallback(
    async (showSkeleton: boolean) => {
      if (showSkeleton) setLoading(true);
      setLoadError(null);

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          router.replace("/");
          return;
        }

        const { data: profileData, error: profileError } = await supabase
          .from("profiles")
          .select(
            "id, full_name, role, school_id, nisn, class_name, assigned_session, schools(name)"
          )
          .eq("id", user.id)
          .maybeSingle();

        if (
          profileError ||
          !profileData ||
          (profileData as Profile).role !== "admin"
        ) {
          router.replace("/");
          return;
        }

        setAdminProfile(profileData as Profile);
        setAdminEmail(user.email ?? "");

        const [
          schoolsRes,
          studentsRes,
          subjectsRes,
          sessionsRes,
          attemptsRes,
          questionsRes,
        ] = await Promise.all([
          supabase.from("schools").select("*").order("name", { ascending: true }),
          supabase
            .from("profiles")
            .select(
              "id, full_name, role, school_id, nisn, class_name, assigned_session, created_at, schools(name, npsn)"
            )
            .eq("role", "siswa")
            .order("full_name", { ascending: true }),
          supabase
            .from("subjects")
            .select("*")
            .order("name", { ascending: true }),
          supabase
            .from("exam_sessions")
            .select("*, subjects(*)")
            .order("session_number", { ascending: true })
            .order("start_time", { ascending: true }),
          supabase
            .from("exam_attempts")
            .select(
              "*, profiles(id, full_name, nisn, class_name, school_id, assigned_session, schools(name)), exam_sessions(*, subjects(*))"
            )
            .order("started_at", { ascending: false }),
          supabase
            .from("questions")
            .select("id", { count: "exact", head: true }),
        ]);

        setSchools((schoolsRes.data ?? []) as School[]);
        setStudents((studentsRes.data ?? []) as Profile[]);
        setSubjects((subjectsRes.data ?? []) as Subject[]);
        setSessions((sessionsRes.data ?? []) as ExamSession[]);
        setAttempts((attemptsRes.data ?? []) as ExamAttempt[]);
        setQuestionCount(questionsRes.count ?? 0);

        const hasError = Boolean(
          schoolsRes.error ||
            studentsRes.error ||
            subjectsRes.error ||
            sessionsRes.error ||
            attemptsRes.error ||
            questionsRes.error
        );
        if (hasError) {
          setLoadError(
            "Sebagian data panel admin gagal dimuat. Klik Muat Ulang untuk mencoba lagi."
          );
        }
      } catch {
        setLoadError(
          "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi."
        );
      } finally {
        if (showSkeleton) setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadData(true);
    };
    void run();
    return () => {
      active = false;
    };
  }, [loadData]);

  const refreshData = useCallback(async () => {
    await loadData(false);
  }, [loadData]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } finally {
      router.replace("/");
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
        <header className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 animate-pulse rounded-xl bg-slate-200" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-40 animate-pulse rounded bg-slate-200" />
                <div className="h-2.5 w-28 animate-pulse rounded bg-slate-100" />
              </div>
            </div>
            <div className="h-9 w-20 animate-pulse rounded-lg bg-slate-100" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 sm:px-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-11 animate-pulse rounded-xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]"
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div
                key={item}
                className="h-[88px] animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]"
              />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]" />
        </main>
      </div>
    );
  }

  if (!adminProfile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4">
        <TactileCard className="w-full max-w-md p-5 text-center">
          {loadError ? (
            <>
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 shadow-[0_2px_0_0_#FECACA]">
                <AlertCircle className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-bold text-[#0F172A]">
                Panel admin belum dapat dimuat
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                {loadError}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <TactileButton
                  size="sm"
                  variant="neutral"
                  onClick={() => void loadData(true)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Muat Ulang
                </TactileButton>
                <TactileButton
                  size="sm"
                  variant="neutral"
                  onClick={() => router.replace("/")}
                >
                  Halaman Masuk
                </TactileButton>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center gap-2.5 text-sm font-semibold text-[#64748B]">
              <Loader2
                className="h-4 w-4 animate-spin text-[#2563EB]"
                aria-hidden="true"
              />
              Mengalihkan ke halaman masuk...
            </div>
          )}
        </TactileCard>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="flex flex-col leading-none">
              <span className="text-base font-extrabold tracking-tight text-[#0F172A]">
                TKA SD CBT{" "}
                <span className="text-[#2563EB]" aria-hidden="true">
                  •
                </span>{" "}
                PANEL ADMIN
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                Manajemen Try Out &amp; Peserta
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2.5 sm:flex">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#EFF6FF] text-xs font-extrabold text-[#1D4ED8]">
                {getInitials(adminProfile.full_name)}
              </span>
              <div className="leading-tight">
                <p className="max-w-[200px] truncate text-sm font-bold text-[#0F172A]">
                  {adminProfile.full_name}
                </p>
                <p className="mt-0.5 max-w-[260px] truncate text-[11px] text-[#64748B]">
                  {adminEmail || "Admin"}
                  {" • "}
                  <span className="font-bold text-[#2563EB]">Admin</span>
                </p>
              </div>
            </div>
            <TactileButton
              variant="neutral"
              size="sm"
              onClick={handleLogout}
              loading={loggingOut}
              className="shrink-0"
            >
              {loggingOut ? null : (
                <LogOut className="h-4 w-4" aria-hidden="true" />
              )}
              Keluar
            </TactileButton>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        <nav
          aria-label="Navigasi panel admin"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {TAB_ITEMS.map(({ key, label, Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-11 w-full select-none items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold tracking-tight transition-all duration-75 active:translate-y-[4px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${
                  active
                    ? "border border-transparent bg-[#2563EB] text-white shadow-[0_4px_0_0_#1E40AF]"
                    : "border border-[#E2E8F0] bg-white text-[#475569] shadow-[0_4px_0_0_#E2E8F0] hover:bg-slate-50"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>

        {loadError ? (
          <TactileCard className="flex flex-col items-start gap-3 border-red-200 bg-red-50 p-4 shadow-[0_3px_0_0_#FECACA] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
              <p className="text-sm leading-relaxed text-red-700">
                {loadError}
              </p>
            </div>
            <TactileButton
              variant="neutral"
              size="sm"
              onClick={() => void loadData(false)}
              className="shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Muat Ulang
            </TactileButton>
          </TactileCard>
        ) : null}

        {activeTab === "ringkasan" ? (
          <OverviewTab
            schools={schools}
            students={students}
            sessions={sessions}
            attempts={attempts}
            questionCount={questionCount}
          />
        ) : null}
        {activeTab === "sesi" ? (
          <SessionsTab
            sessions={sessions}
            subjects={subjects}
            onChanged={refreshData}
            notify={notify}
          />
        ) : null}
        {activeTab === "peserta" ? (
          <ParticipantsTab
            schools={schools}
            students={students}
            onChanged={refreshData}
            notify={notify}
          />
        ) : null}
        {activeTab === "rekap" ? (
          <ReportsTab
            attempts={attempts}
            sessions={sessions}
            schools={schools}
            notify={notify}
          />
        ) : null}
      </main>

      {toast ? (
        <div
          className="pointer-events-none fixed bottom-5 right-5 z-[60] w-full max-w-sm px-4 sm:px-0"
          role="status"
          aria-live="polite"
        >
          <div
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white px-4 py-3 ${
              toast.type === "success"
                ? "border-emerald-200 shadow-[0_4px_0_0_#A7F3D0]"
                : toast.type === "error"
                  ? "border-red-200 shadow-[0_4px_0_0_#FECACA]"
                  : "border-blue-200 shadow-[0_4px_0_0_#BFDBFE]"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]"
                aria-hidden="true"
              />
            ) : toast.type === "error" ? (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
            ) : (
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]"
                aria-hidden="true"
              />
            )}
            <p className="flex-1 text-sm font-semibold leading-relaxed text-[#0F172A]">
              {toast.message}
            </p>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Tutup notifikasi"
              className="-mr-1 -mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
