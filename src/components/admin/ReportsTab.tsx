"use client";

import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Search,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import type { ExamAttempt, ExamSession, School } from "@/types/database";
import {
  SEARCH_INPUT_CLASS,
  SELECT_CLASS,
  TABLE_WRAP_CLASS,
  TD_COMPACT_CLASS,
  TH_COMPACT_CLASS,
  formatDateInput,
  formatDateTime,
  formatKloter,
  formatScore,
  getAttemptSession,
  getAttemptStudent,
  getStudentSchoolName,
  getSubject,
  slugifyFilenamePart,
  type NotifyAdmin,
} from "./admin-utils";

interface ReportsTabProps {
  attempts: ExamAttempt[];
  sessions: ExamSession[];
  schools: School[];
  notify: NotifyAdmin;
}

function kloterBadgeClass(value: number | null | undefined): string {
  if (value === 1) return "border-blue-200 bg-blue-50 text-blue-700";
  if (value === 2) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  return "border-slate-200 bg-slate-50 text-slate-600";
}

export default function ReportsTab({
  attempts,
  sessions,
  schools,
  notify,
}: ReportsTabProps) {
  const [sessionFilter, setSessionFilter] = useState("all");
  const [schoolFilter, setSchoolFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("all");
  const [search, setSearch] = useState("");

  const classOptions = useMemo(() => {
    const values = new Set<string>();
    for (const attempt of attempts) {
      const student = getAttemptStudent(attempt);
      const className = student?.class_name?.trim();
      if (className) values.add(className);
    }
    return Array.from(values).sort((first, second) =>
      first.localeCompare(second, "id")
    );
  }, [attempts]);

  const filteredAttempts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return attempts.filter((attempt) => {
      const student = getAttemptStudent(attempt);
      if (sessionFilter !== "all" && attempt.session_id !== sessionFilter) {
        return false;
      }
      if (schoolFilter !== "all" && student?.school_id !== schoolFilter) {
        return false;
      }
      if (classFilter !== "all" && (student?.class_name ?? "") !== classFilter) {
        return false;
      }
      if (query) {
        const nameMatch = student?.full_name?.toLowerCase().includes(query);
        const nisnMatch = (student?.nisn ?? "").toLowerCase().includes(query);
        if (!nameMatch && !nisnMatch) return false;
      }
      return true;
    });
  }, [attempts, sessionFilter, schoolFilter, classFilter, search]);

  const sortedAttempts = useMemo(() => {
    return [...filteredAttempts].sort((first, second) => {
      const firstSubmitted = Boolean(first.submitted_at);
      const secondSubmitted = Boolean(second.submitted_at);
      if (firstSubmitted !== secondSubmitted) return firstSubmitted ? -1 : 1;

      if (firstSubmitted && secondSubmitted) {
        const scoreDiff = (Number(second.score) || 0) - (Number(first.score) || 0);
        if (scoreDiff !== 0) return scoreDiff;
        return (
          new Date(first.submitted_at ?? 0).getTime() -
          new Date(second.submitted_at ?? 0).getTime()
        );
      }

      return (
        new Date(second.started_at).getTime() -
        new Date(first.started_at).getTime()
      );
    });
  }, [filteredAttempts]);

  function handleExport() {
    if (sortedAttempts.length === 0) {
      notify("info", "Tidak ada data rekap yang dapat diekspor.");
      return;
    }

    const selectedSession =
      sessionFilter === "all"
        ? null
        : sessions.find((session) => session.id === sessionFilter) ?? null;
    const rawSessionPart = selectedSession
      ? selectedSession.title ||
        `sesi-${selectedSession.session_number}`
      : "semua-sesi";
    const sessionPart = slugifyFilenamePart(rawSessionPart) || "semua-sesi";
    const filename = `rekap-tryout-${sessionPart}-${formatDateInput()}.xlsx`;

    const rows = sortedAttempts.map((attempt, index) => {
      const student = getAttemptStudent(attempt);
      const session = getAttemptSession(attempt);
      const subject = session ? getSubject(session.subjects) : null;

      return {
        No: index + 1,
        "Nama Siswa": student?.full_name || "-",
        NISN: student?.nisn || "-",
        Sekolah: getStudentSchoolName(student),
        Kelas: student?.class_name || "-",
        Kloter: formatKloter(student?.assigned_session),
        Sesi: session ? `Sesi ${session.session_number}` : "-",
        "Mata Pelajaran": subject?.name || "-",
        Status: attempt.submitted_at ? "Selesai" : "Sedang Berjalan",
        Benar: attempt.correct_count ?? 0,
        Salah: attempt.wrong_count ?? 0,
        Skor: Number(attempt.score) || 0,
        "Waktu Submit": attempt.submitted_at
          ? formatDateTime(attempt.submitted_at)
          : "-",
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet["!cols"] = [
      { wch: 6 },
      { wch: 28 },
      { wch: 16 },
      { wch: 30 },
      { wch: 10 },
      { wch: 12 },
      { wch: 20 },
      { wch: 10 },
      { wch: 16 },
      { wch: 8 },
      { wch: 8 },
      { wch: 8 },
      { wch: 22 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Rekap Try Out");
    XLSX.writeFile(workbook, filename);
    notify(
      "success",
      `Rekap ${rows.length} peserta berhasil diekspor ke Excel.`
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
            Rekap &amp; Ekspor
          </h2>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Lihat peringkat pengerjaan siswa dan ekspor rekap sesuai filter
            menjadi file Excel.
          </p>
        </div>
        <TactileButton
          size="sm"
          onClick={handleExport}
          disabled={sortedAttempts.length === 0}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Ekspor Excel (.xlsx)
        </TactileButton>
      </div>

      <TactileCard className="p-4">
        <div className="flex items-center gap-2 text-xs font-bold text-[#475569]">
          <FileSpreadsheet className="h-4 w-4 text-[#059669]" aria-hidden="true" />
          Filter Data Rekap
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama atau NISN..."
              aria-label="Cari peserta pada rekap"
              className={SEARCH_INPUT_CLASS}
            />
          </div>
          <select
            value={sessionFilter}
            onChange={(event) => setSessionFilter(event.target.value)}
            aria-label="Filter sesi rekap"
            className={SELECT_CLASS}
          >
            <option value="all">Semua Sesi</option>
            {sessions.map((session) => (
              <option key={session.id} value={session.id}>
                Sesi {session.session_number} -{" "}
                {session.title || "Try Out TKA SD"}
              </option>
            ))}
          </select>
          <select
            value={schoolFilter}
            onChange={(event) => setSchoolFilter(event.target.value)}
            aria-label="Filter sekolah rekap"
            className={SELECT_CLASS}
          >
            <option value="all">Semua Sekolah</option>
            {schools.map((school) => (
              <option key={school.id} value={school.id}>
                {school.name}
              </option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(event) => setClassFilter(event.target.value)}
            aria-label="Filter kelas rekap"
            className={SELECT_CLASS}
          >
            <option value="all">Semua Kelas</option>
            {classOptions.map((className) => (
              <option key={className} value={className}>
                {className}
              </option>
            ))}
          </select>
        </div>
      </TactileCard>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
              Tabel Peringkat Peserta
            </h3>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
              <BarChart3 className="h-3 w-3" aria-hidden="true" />
              {sortedAttempts.length} dari {attempts.length} pengerjaan
            </span>
          </div>
          <p className="text-[11px] text-[#64748B]">
            Diurutkan berdasarkan skor tertinggi untuk peserta yang sudah
            selesai.
          </p>
        </div>

        {attempts.length === 0 ? (
          <TactileCard className="flex flex-col items-center justify-center px-6 py-7 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
              <BarChart3 className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
              Belum ada data pengerjaan
            </p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
              Rekap akan muncul otomatis setelah siswa mulai mengerjakan sesi
              try out.
            </p>
          </TactileCard>
        ) : (
          <div className={TABLE_WRAP_CLASS}>
            <table className="w-full min-w-[940px] border-collapse">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                <tr>
                  <th className={`${TH_COMPACT_CLASS} w-10`}>#</th>
                  <th className={TH_COMPACT_CLASS}>Nama &amp; NISN</th>
                  <th className={TH_COMPACT_CLASS}>Sekolah</th>
                  <th className={TH_COMPACT_CLASS}>Kelas</th>
                  <th className={TH_COMPACT_CLASS}>Kloter</th>
                  <th className={TH_COMPACT_CLASS}>Sesi &amp; Mapel</th>
                  <th className={TH_COMPACT_CLASS}>Status</th>
                  <th className={TH_COMPACT_CLASS}>Benar / Salah</th>
                  <th className={TH_COMPACT_CLASS}>Skor</th>
                  <th className={TH_COMPACT_CLASS}>Waktu Submit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {sortedAttempts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-3 py-7 text-center text-sm text-[#64748B]"
                    >
                      Tidak ada data pengerjaan yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  sortedAttempts.map((attempt, index) => {
                    const student = getAttemptStudent(attempt);
                    const session = getAttemptSession(attempt);
                    const subject = session ? getSubject(session.subjects) : null;
                    const isSubmitted = Boolean(attempt.submitted_at);
                    const isTopThree = index < 3;

                    return (
                      <tr key={attempt.id} className="hover:bg-slate-50/70">
                        <td className={TD_COMPACT_CLASS}>
                          <span
                            className={`inline-flex h-6 min-w-6 items-center justify-center rounded-lg border px-1.5 text-[11px] font-extrabold tabular-nums ${
                              isTopThree
                                ? "border-blue-200 bg-blue-50 text-blue-700"
                                : "border-[#E2E8F0] bg-white text-[#64748B]"
                            }`}
                          >
                            {index + 1}
                          </span>
                        </td>
                        <td className="max-w-[180px] px-3 py-2.5">
                          <p className="truncate text-sm font-bold text-[#0F172A]">
                            {student?.full_name || "-"}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                            {student?.nisn || "-"}
                          </p>
                        </td>
                        <td className="max-w-[150px] truncate px-3 py-2.5 text-xs text-[#475569]">
                          {getStudentSchoolName(student)}
                        </td>
                        <td className={`${TD_COMPACT_CLASS} text-xs`}>
                          {student?.class_name || "-"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${kloterBadgeClass(
                              student?.assigned_session
                            )}`}
                          >
                            {formatKloter(student?.assigned_session)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold text-[#475569] tabular-nums">
                            {session
                              ? `Sesi ${session.session_number}`
                              : "Sesi -"}
                          </span>
                          <p className="mt-0.5 max-w-[130px] truncate text-[11px] text-[#64748B]">
                            {subject?.name || "-"}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                              isSubmitted
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {isSubmitted ? "Selesai" : "Sedang Berjalan"}
                          </span>
                        </td>
                        <td className={`${TD_COMPACT_CLASS} text-xs tabular-nums`}>
                          <span className="font-bold text-emerald-700">
                            {attempt.correct_count ?? 0}
                          </span>
                          <span className="mx-1 text-[#CBD5E1]">/</span>
                          <span className="font-bold text-red-600">
                            {attempt.wrong_count ?? 0}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-sm font-extrabold text-[#0F172A] tabular-nums">
                          {formatScore(attempt.score)}
                        </td>
                        <td className={`${TD_COMPACT_CLASS} text-xs text-[#475569] tabular-nums`}>
                          {attempt.submitted_at
                            ? formatDateTime(attempt.submitted_at)
                            : "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
