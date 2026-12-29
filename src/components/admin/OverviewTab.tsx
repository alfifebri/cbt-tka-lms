import type { ReactNode } from "react";
import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardList,
  Clock,
  Users,
} from "lucide-react";
import TactileCard from "@/components/ui/TactileCard";
import type {
  ExamAttempt,
  ExamSession,
  Profile,
  School,
} from "@/types/database";
import {
  TABLE_WRAP_CLASS,
  TD_CLASS,
  TH_CLASS,
  formatDateTime,
  formatScore,
  getSubject,
} from "./admin-utils";

interface OverviewTabProps {
  schools: School[];
  students: Profile[];
  sessions: ExamSession[];
  attempts: ExamAttempt[];
  questionCount: number;
}

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  iconClass: string;
}

function KpiCard({ label, value, icon, iconClass }: KpiCardProps) {
  return (
    <TactileCard className="flex items-center gap-2.5 px-3.5 py-3">
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[10px] font-bold uppercase tracking-wide text-[#64748B]">
          {label}
        </p>
        <p className="mt-0.5 text-xl font-extrabold leading-tight tracking-tight text-[#0F172A] tabular-nums">
          {value}
        </p>
      </div>
    </TactileCard>
  );
}

export default function OverviewTab({
  schools,
  students,
  sessions,
  attempts,
  questionCount,
}: OverviewTabProps) {
  const activeSessions = sessions.filter((session) => session.is_active).length;
  const submittedAttempts = attempts.filter((attempt) =>
    Boolean(attempt.submitted_at)
  );
  const averageScore =
    submittedAttempts.length > 0
      ? submittedAttempts.reduce(
          (total, attempt) => total + (Number(attempt.score) || 0),
          0
        ) / submittedAttempts.length
      : null;

  const totalStudents = students.length;
  const sesi1Count = students.filter(
    (student) => student.assigned_session === 1
  ).length;
  const sesi2Count = students.filter(
    (student) => student.assigned_session === 2
  ).length;
  const openCount = totalStudents - sesi1Count - sesi2Count;

  const distribution = [
    {
      label: "Sesi 1",
      description: "Kloter gelombang pertama",
      count: sesi1Count,
      color: "#2563EB",
      badge: "border-blue-200 bg-blue-50 text-blue-700",
    },
    {
      label: "Sesi 2",
      description: "Kloter gelombang kedua",
      count: sesi2Count,
      color: "#059669",
      badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    },
    {
      label: "Mode Terbuka",
      description: "Belum dikunci kloter",
      count: openCount,
      color: "#64748B",
      badge: "border-slate-200 bg-slate-50 text-slate-600",
    },
  ];

  const sortedSessions = [...sessions].sort((first, second) => {
    if (first.session_number !== second.session_number) {
      return first.session_number - second.session_number;
    }
    return (
      new Date(first.start_time).getTime() -
      new Date(second.start_time).getTime()
    );
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
          Ringkasan Operasional
        </h2>
        <p className="mt-0.5 text-sm text-[#64748B]">
          Pantau kondisi sekolah, peserta, sesi try out, dan hasil pengerjaan
          secara singkat.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <KpiCard
          label="Total Sekolah"
          value={schools.length}
          icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
          iconClass="border border-blue-200 bg-blue-50 text-[#2563EB] shadow-[0_2px_0_0_#BFDBFE]"
        />
        <KpiCard
          label="Total Siswa"
          value={totalStudents}
          icon={<Users className="h-5 w-5" aria-hidden="true" />}
          iconClass="border border-emerald-200 bg-emerald-50 text-[#059669] shadow-[0_2px_0_0_#A7F3D0]"
        />
        <KpiCard
          label="Sesi Aktif"
          value={activeSessions}
          icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />}
          iconClass="border border-amber-200 bg-amber-50 text-[#D97706] shadow-[0_2px_0_0_#FDE68A]"
        />
        <KpiCard
          label="Bank Soal"
          value={questionCount}
          icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
          iconClass="border border-blue-200 bg-blue-50 text-[#2563EB] shadow-[0_2px_0_0_#BFDBFE]"
        />
        <KpiCard
          label="Ujian Selesai"
          value={submittedAttempts.length}
          icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
          iconClass="border border-emerald-200 bg-emerald-50 text-[#059669] shadow-[0_2px_0_0_#A7F3D0]"
        />
        <KpiCard
          label="Rata-rata Nilai Global"
          value={averageScore === null ? "-" : formatScore(averageScore)}
          icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
          iconClass="border border-amber-200 bg-amber-50 text-[#D97706] shadow-[0_2px_0_0_#FDE68A]"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <TactileCard className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                Distribusi Kloter Siswa
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Sebaran peserta berdasarkan kloter sesi.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-bold text-[#475569] tabular-nums">
              {totalStudents} siswa
            </span>
          </div>

          <div className="mt-3.5 space-y-3">
            {distribution.map((item) => {
              const percent =
                totalStudents > 0
                  ? Math.round((item.count / totalStudents) * 100)
                  : 0;
              return (
                <div key={item.label}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${item.badge}`}
                      >
                        {item.label}
                      </span>
                      <span className="hidden text-[11px] text-[#64748B] sm:inline">
                        {item.description}
                      </span>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-[#0F172A] tabular-nums">
                      {item.count}{" "}
                      <span className="font-semibold text-[#64748B]">
                        ({percent}%)
                      </span>
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${percent}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </TactileCard>

        <div className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                Jadwal Sesi Saat Ini
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Ringkasan seluruh sesi try out yang sudah dibuat.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {sessions.length} sesi
            </span>
          </div>

          {sortedSessions.length === 0 ? (
            <TactileCard className="flex flex-col items-center justify-center px-6 py-7 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
                <CalendarDays className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
                Belum ada sesi try out
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
                Buat sesi pertama di tab Sesi &amp; Kloter agar jadwal try out
                tampil di sini.
              </p>
            </TactileCard>
          ) : (
            <div className={TABLE_WRAP_CLASS}>
              <table className="w-full min-w-[620px] border-collapse">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                  <tr>
                    <th className={TH_CLASS}>Sesi</th>
                    <th className={TH_CLASS}>Judul &amp; Mapel</th>
                    <th className={TH_CLASS}>Jadwal</th>
                    <th className={TH_CLASS}>Durasi</th>
                    <th className={TH_CLASS}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {sortedSessions.map((session) => {
                    const subject = getSubject(session.subjects);
                    return (
                      <tr key={session.id} className="align-top">
                        <td className={TD_CLASS}>
                          <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-xs font-bold text-[#475569] tabular-nums">
                            Sesi {session.session_number}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <p className="font-bold text-[#0F172A]">
                            {session.title ||
                              `Try Out TKA SD Sesi ${session.session_number}`}
                          </p>
                          <p className="mt-0.5 text-xs text-[#64748B]">
                            {subject?.name || "Mata pelajaran belum diatur"}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs leading-relaxed text-[#475569] tabular-nums">
                          <span className="block">
                            {formatDateTime(session.start_time)}
                          </span>
                          <span className="block">
                            s.d. {formatDateTime(session.end_time)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-sm text-[#334155] tabular-nums">
                          {session.duration_minutes} menit
                        </td>
                        <td className={TD_CLASS}>
                          <span
                            className={`inline-flex items-center rounded-lg border px-2 py-1 text-[11px] font-bold ${
                              session.is_active
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-slate-50 text-slate-600"
                            }`}
                          >
                            {session.is_active ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
