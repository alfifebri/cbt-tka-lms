"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  ListChecks,
  Lock,
  LogOut,
  RefreshCw,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import { supabase } from "@/lib/supabase";
import type {
  ExamAttempt,
  ExamSession,
  LmsMaterial,
  Profile,
  Subject,
} from "@/types/database";

interface ProfileWithSchool extends Profile {
  schools?: { name: string } | { name: string }[] | null;
}

function getSchoolName(profile: ProfileWithSchool): string {
  const schools = profile.schools;
  if (!schools) return "Sekolah belum terhubung";
  if (Array.isArray(schools)) {
    return schools[0]?.name ?? "Sekolah belum terhubung";
  }
  return schools.name ?? "Sekolah belum terhubung";
}

function getSubject(value: unknown): Subject | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] as Subject) ?? null;
  return value as Subject;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatScore(score: unknown): string {
  const value = Number(score);
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

type SessionStatus = "not_started" | "in_progress" | "finished";

function getSessionStatus(attempt?: ExamAttempt): SessionStatus {
  if (!attempt) return "not_started";
  if (attempt.submitted_at) return "finished";
  return "in_progress";
}

const STATUS_META: Record<SessionStatus, { label: string; badge: string }> = {
  not_started: {
    label: "Belum Dimulai",
    badge: "border-slate-200 bg-slate-50 text-slate-600",
  },
  in_progress: {
    label: "Sedang Berjalan",
    badge: "border-amber-200 bg-amber-50 text-amber-800",
  },
  finished: {
    label: "Selesai",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
};

const LINK_BUTTON_BASE =
  "inline-flex h-11 w-full select-none items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-all duration-75 active:translate-y-[4px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2";

const LINK_PRIMARY = `${LINK_BUTTON_BASE} border border-transparent bg-[#2563EB] text-white shadow-[0_4px_0_0_#1E40AF] hover:bg-[#1D4ED8]`;
const LINK_NEUTRAL = `${LINK_BUTTON_BASE} border border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_4px_0_0_#E2E8F0] hover:bg-slate-50`;
const LINK_LOCKED =
  "inline-flex h-11 w-full cursor-not-allowed select-none items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-slate-100 px-5 text-sm font-semibold text-[#64748B]";

function SubjectBadge({ subject }: { subject: Subject | null }) {
  if (!subject) {
    return (
      <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold text-[#475569]">
        Mata Pelajaran
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
      style={{ backgroundColor: subject.color_accent || "#2563EB" }}
    >
      {subject.name}
    </span>
  );
}

export default function SiswaDashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [materialsError, setMaterialsError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileWithSchool | null>(null);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [attemptsBySession, setAttemptsBySession] = useState<
    Record<string, ExamAttempt>
  >({});
  const [materials, setMaterials] = useState<LmsMaterial[]>([]);
  const [loggingOut, setLoggingOut] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      setMaterialsError(null);

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (!active) return;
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

        if (!active) return;
        if (
          profileError ||
          !profileData ||
          (profileData as Profile).role !== "siswa"
        ) {
          router.replace("/");
          return;
        }

        setProfile(profileData as ProfileWithSchool);
        setAttemptsBySession({});

        const [sessionsRes, attemptsRes, materialsRes] = await Promise.all([
          supabase
            .from("exam_sessions")
            .select("*, subjects(*)")
            .eq("is_active", true)
            .order("session_number", { ascending: true }),
          supabase
            .from("exam_attempts")
            .select("*")
            .eq("student_id", user.id),
          supabase
            .from("lms_materials")
            .select("*, subjects(*)")
            .order("created_at", { ascending: false }),
        ]);

        if (!active) return;

        if (sessionsRes.error) {
          setError(
            "Sesi try out gagal dimuat. Periksa koneksi internet Anda lalu coba lagi."
          );
        } else {
          setSessions((sessionsRes.data ?? []) as ExamSession[]);
        }

        if (attemptsRes.error) {
          setError((prev) =>
            prev ??
            "Data pengerjaan try out gagal dimuat. Muat ulang halaman untuk mencoba lagi."
          );
        } else {
          const attemptMap: Record<string, ExamAttempt> = {};
          for (const attempt of (attemptsRes.data ?? []) as ExamAttempt[]) {
            const existing = attemptMap[attempt.session_id];
            const currentTime = new Date(attempt.started_at).getTime();
            const existingTime = existing
              ? new Date(existing.started_at).getTime()
              : -Infinity;
            if (!existing || currentTime > existingTime) {
              attemptMap[attempt.session_id] = attempt;
            }
          }
          setAttemptsBySession(attemptMap);
        }

        if (materialsRes.error) {
          setMaterialsError(
            "Materi belajar gagal dimuat. Coba muat ulang halaman."
          );
        } else {
          setMaterials((materialsRes.data ?? []) as LmsMaterial[]);
        }
      } catch {
        if (active) {
          setError(
            "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [router, reloadKey]);

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } finally {
      router.replace("/");
    }
  }, [loggingOut, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
        <header className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 animate-pulse rounded-xl bg-slate-200" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200" />
                <div className="h-2.5 w-16 animate-pulse rounded bg-slate-100" />
              </div>
            </div>
            <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 px-4 py-7 sm:px-6">
          <div className="h-40 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]" />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="h-56 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]" />
            <div className="h-56 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]" />
          </div>
          <div className="h-32 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]" />
        </main>
      </div>
    );
  }

  const schoolName = profile ? getSchoolName(profile) : "";
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || "Siswa";
  const assignedSession = profile?.assigned_session ?? null;
  const availableCount =
    assignedSession === null
      ? sessions.length
      : sessions.filter(
          (session) => session.session_number === assignedSession
        ).length;
  const finishedSessions = sessions.filter((session) => {
    const attempt = attemptsBySession[session.id];
    return Boolean(attempt?.submitted_at);
  });
  const finishedCount = finishedSessions.length;
  const averageScore =
    finishedCount > 0
      ? finishedSessions.reduce(
          (total, session) =>
            total + (Number(attemptsBySession[session.id]?.score) || 0),
          0
        ) / finishedCount
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/dashboard/siswa"
            className="flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]">
              <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-base font-extrabold tracking-tight text-[#0F172A]">
                TKA SD CBT
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                Portal Siswa
              </span>
            </span>
          </Link>

          <div className="flex items-center gap-3">
            {profile ? (
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#EFF6FF] text-xs font-extrabold text-[#1D4ED8]">
                  {getInitials(profile.full_name)}
                </span>
                <div className="leading-tight">
                  <p className="max-w-[180px] truncate text-sm font-bold text-[#0F172A] sm:max-w-[240px]">
                    {profile.full_name}
                  </p>
                  <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-[#64748B] sm:max-w-[460px]">
                    <span className="tabular-nums">
                      NISN {profile.nisn || "-"}
                    </span>
                    {" • "}
                    Kelas {profile.class_name || "-"}
                    {" • "}
                    {schoolName}
                  </p>
                </div>
              </div>
            ) : null}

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

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-5 sm:px-6 sm:py-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                Halo, {firstName}!
              </h1>
              {assignedSession !== null ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Kloter Sesi {assignedSession}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-[#64748B]">
              Pilih sesi try out di bawah atau pelajari materi dari guru.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 shadow-[0_2px_0_0_#E2E8F0]">
              <ListChecks
                className="h-3.5 w-3.5 text-[#2563EB]"
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold text-[#64748B]">
                Sesi Aktif
              </span>
              <span className="text-sm font-extrabold text-[#0F172A] tabular-nums">
                {availableCount}
              </span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 shadow-[0_2px_0_0_#E2E8F0]">
              <CheckCircle2
                className="h-3.5 w-3.5 text-[#059669]"
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold text-[#64748B]">
                Selesai
              </span>
              <span className="text-sm font-extrabold text-[#0F172A] tabular-nums">
                {finishedCount}
              </span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 shadow-[0_2px_0_0_#E2E8F0]">
              <BarChart3
                className="h-3.5 w-3.5 text-[#D97706]"
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold text-[#64748B]">
                Rata-rata Nilai
              </span>
              <span className="text-sm font-extrabold text-[#0F172A] tabular-nums">
                {averageScore === null ? "-" : formatScore(averageScore)}
              </span>
            </div>
          </div>
        </div>

        {error ? (
          <TactileCard className="flex flex-col items-start gap-3 border-red-200 bg-red-50 p-4 shadow-[0_3px_0_0_#FECACA] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
              <p className="text-sm leading-relaxed text-red-700">{error}</p>
            </div>
            <TactileButton
              variant="neutral"
              size="sm"
              onClick={() => setReloadKey((key) => key + 1)}
              className="shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Muat Ulang
            </TactileButton>
          </TactileCard>
        ) : null}

        <section>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
              Sesi Try Out Aktif
            </h2>
            <p className="mt-0.5 text-sm text-[#64748B]">
              Kerjakan sesi yang tersedia. Progres jawaban tersimpan otomatis
              selama ujian berlangsung.
            </p>
            {assignedSession !== null ? (
              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#1D4ED8]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Akun Anda terdaftar di Sesi {assignedSession}.
              </p>
            ) : null}
          </div>

          {sessions.length === 0 && !error ? (
            <TactileCard className="mt-4 flex flex-col items-center justify-center px-6 py-7 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
                <Clock className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
                Belum ada sesi try out aktif
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
                Guru atau admin sekolah belum membuka sesi try out. Cek kembali
                halaman ini setelah jadwal try out diumumkan.
              </p>
            </TactileCard>
          ) : null}

          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
            {sessions.map((session) => {
              const subject = getSubject(session.subjects);
              const accent = subject?.color_accent || "#2563EB";
              const attempt = attemptsBySession[session.id];
              const status = getSessionStatus(attempt);
              const statusMeta = STATUS_META[status];
              const correct = attempt?.correct_count ?? 0;
              const wrong = attempt?.wrong_count ?? 0;
              const locked =
                assignedSession !== null &&
                session.session_number !== assignedSession;

              return (
                <TactileCard
                  key={session.id}
                  className={`flex h-full flex-col overflow-hidden ${
                    locked ? "opacity-70 grayscale-[35%]" : ""
                  }`}
                >
                  <div
                    className="h-1.5 w-full shrink-0 rounded-t-2xl"
                    style={{ backgroundColor: accent }}
                    aria-hidden="true"
                  />

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-[#64748B] tabular-nums">
                            Sesi {session.session_number}
                          </span>
                          <SubjectBadge subject={subject} />
                        </div>
                        <h3 className="mt-2 text-lg font-extrabold leading-snug tracking-tight text-[#0F172A]">
                          {session.title ||
                            `Try Out TKA SD Sesi ${session.session_number}`}
                        </h3>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-lg border px-2 py-1 text-[11px] font-bold ${statusMeta.badge}`}
                        >
                          {statusMeta.label}
                        </span>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Kloter Sesi {assignedSession}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="tabular-nums">
                          {session.duration_minutes} menit
                        </span>
                      </span>
                      <span className="text-[#CBD5E1]" aria-hidden="true">
                        •
                      </span>
                      <span>Pilihan ganda</span>
                    </div>

                    <div className="mt-4 flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                      {status === "finished" && attempt ? (
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
                              Skor Akhir
                            </p>
                            <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#0F172A] tabular-nums">
                              {formatScore(attempt.score)}
                            </p>
                            <p className="mt-1 text-[11px] leading-relaxed text-[#64748B]">
                              Sudah dikumpulkan. Rincian tersedia di layar
                              hasil.
                            </p>
                          </div>
                          <div className="shrink-0 text-right text-xs leading-relaxed text-[#475569]">
                            <p>
                              <span className="font-bold text-[#059669] tabular-nums">
                                {correct}
                              </span>{" "}
                              benar
                            </p>
                            <p>
                              <span className="font-bold text-red-600 tabular-nums">
                                {wrong}
                              </span>{" "}
                              salah
                            </p>
                          </div>
                        </div>
                      ) : status === "in_progress" && attempt ? (
                        <div>
                          <p className="text-xs font-bold text-[#0F172A]">
                            Ujian sedang berjalan
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                            Dimulai{" "}
                            <span className="tabular-nums">
                              {formatDate(attempt.started_at)}
                            </span>
                            . Lanjutkan dari soal terakhir yang tersimpan.
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p className="text-xs font-bold text-[#0F172A]">
                            Belum dikerjakan
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                            Timer berjalan setelah ujian dimulai. Jawaban
                            tersimpan otomatis selama pengerjaan.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-4">
                      {locked ? (
                        <button
                          type="button"
                          disabled
                          className={LINK_LOCKED}
                        >
                          <Lock className="h-4 w-4" aria-hidden="true" />
                          Terkunci • Jadwal Sesi {assignedSession}
                        </button>
                      ) : (
                        <Link
                          href={`/ujian/${session.id}`}
                          className={
                            status === "finished" ? LINK_NEUTRAL : LINK_PRIMARY
                          }
                        >
                          {status === "finished"
                            ? "Lihat Hasil"
                            : status === "in_progress"
                              ? "Lanjutkan Ujian"
                              : "Mulai Ujian"}
                        </Link>
                      )}
                    </div>
                  </div>
                </TactileCard>
              );
            })}
          </div>
        </section>

        <section>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                Materi Belajar (LMS)
              </h2>
              <p className="mt-1 text-sm text-[#64748B]">
                Rangkuman dan bahan belajar dari guru untuk persiapan try out.
              </p>
            </div>
            {materials.length > 0 ? (
              <span className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
                {materials.length} materi
              </span>
            ) : null}
          </div>

          {materialsError ? (
            <TactileCard className="mt-4 flex items-start gap-2.5 border-red-200 bg-red-50 p-4 shadow-[0_3px_0_0_#FECACA]">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
              <p className="text-sm leading-relaxed text-red-700">
                {materialsError}
              </p>
            </TactileCard>
          ) : materials.length === 0 ? (
            <TactileCard className="mt-4 flex flex-col items-center justify-center px-6 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
                <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
                Belum ada materi belajar
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
                Guru belum mengunggah materi untuk saat ini. Cek kembali
                halaman ini setelah materi dibagikan.
              </p>
            </TactileCard>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {materials.map((material) => {
                const subject = getSubject(material.subjects);
                return (
                  <TactileCard
                    key={material.id}
                    className="flex h-full flex-col p-4 sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <SubjectBadge subject={subject} />
                          {material.file_type ? (
                            <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold uppercase text-[#475569]">
                              {material.file_type}
                            </span>
                          ) : null}
                        </div>
                        <h3 className="mt-2 text-base font-bold leading-snug text-[#0F172A]">
                          {material.title}
                        </h3>
                        {material.description ? (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#475569]">
                            {material.description}
                          </p>
                        ) : null}
                      </div>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#2563EB] shadow-[0_2px_0_0_#E2E8F0]">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
                      <span className="text-[11px] text-[#64748B] tabular-nums">
                        {formatDate(material.created_at)}
                      </span>
                      {material.file_url ? (
                        <a
                          href={material.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 select-none items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#2563EB] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
                        >
                          Buka Materi
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <span className="text-[11px] font-medium text-[#64748B]">
                          Berkas belum tersedia
                        </span>
                      )}
                    </div>
                  </TactileCard>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-[#E2E8F0] px-4 py-3 text-center text-[11px] text-[#64748B] sm:px-6">
        © 2026 Portal CBT TKA SD &amp; LMS
      </footer>
    </div>
  );
}
