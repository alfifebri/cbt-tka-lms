"use client";

import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  BarChart3,
  Building2,
  Download,
  Search,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import type { ExamAttempt, ExamSession } from "@/types/database";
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
} from "./guru-utils";

interface ResultsTabProps {
  attempts: ExamAttempt[];
  sessions: ExamSession[];
  schoolName: string;
  notify: NotifyAdmin;
}

export default function ResultsTab({
  attempts,
  sessions,
  schoolName,
  notify,
}: ResultsTabProps) {
  const [search, setSearch] = useState("");
  const [sessionFilter, setSessionFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("all");

  const classOptions = useMemo(() => {
    const values = new Set<string>();
    for (const attempt of attempts) {
      const className = getAttemptStudent(attempt)?.class_name?.trim();
      if (className) values.add(className);
    }
    return Array.from(values).sort((first, second) =>
      first.localeCompare(second, "id")
    );
  }, [attempts]);

  const sortedAttempts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = attempts.filter((attempt) => {
      const student = getAttemptStudent(attempt);
      if (sessionFilter !== "all" && attempt.session_id !== sessionFilter) {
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

    return [...filtered].sort((first, second) => {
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
  }, [attempts, search, sessionFilter, classFilter]);

  function handleExport() {
    if (sortedAttempts.length === 0) {
      notify("info", "Tidak ada data hasil siswa yang dapat diekspor.");
      return;
    }

    const rows = sortedAttempts.map((attempt, index) => {
      const student = getAttemptStudent(attempt);
      const session = getAttemptSession(attempt);
      const subject = session ? getSubject(session.subjects) : null;
      return {
        No: index + 1,
        "Nama Siswa": student?.full_name || "-",
        NISN: student?.nisn || "-",
        Sekolah: getStudentSchoolName(student) || schoolName,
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
      { wch: 26 },
      { wch: 10 },
      { wch: 12 },
      { wch: 10 },
      { wch: 20 },
      { wch: 16 },
      { wch: 8 },
      { wch: 8 },
      { wch: 8 },
      { wch: 22 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Hasil Siswa");
    const schoolPart = slugifyFilenamePart(schoolName) || "sekolah";
    XLSX.writeFile(
      workbook,
      `hasil-siswa-${schoolPart}-${formatDateInput()}.xlsx`
    );
    notify(
      "success",
      `Hasil ${rows.length} pengerjaan siswa berhasil diekspor ke Excel.`
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
              Hasil Siswa
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
              <Building2 className="h-3 w-3" aria-hidden="true" />
              {schoolName}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Rekap hasil try out siswa sekolah Anda, diurutkan dari skor
            tertinggi.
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

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_200px_160px]">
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
            aria-label="Cari siswa pada hasil ujian"
            className={SEARCH_INPUT_CLASS}
          />
        </div>
        <select
          value={sessionFilter}
          onChange={(event) => setSessionFilter(event.target.value)}
          aria-label="Filter sesi"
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
          value={classFilter}
          onChange={(event) => setClassFilter(event.target.value)}
          aria-label="Filter kelas"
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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
            Tabel Hasil Pengerjaan
          </h3>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
            <BarChart3 className="h-3 w-3" aria-hidden="true" />
            {sortedAttempts.length} dari {attempts.length} pengerjaan
          </span>
        </div>
        <p className="text-[11px] text-[#64748B]">
          Data mengikuti siswa yang terdaftar di sekolah Anda.
        </p>
      </div>

      {attempts.length === 0 ? (
        <TactileCard className="flex flex-col items-center justify-center px-6 py-7 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
            <BarChart3 className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
            Belum ada hasil pengerjaan
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Hasil siswa akan muncul otomatis setelah mereka mengerjakan sesi
            try out.
          </p>
        </TactileCard>
      ) : (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full min-w-[880px] border-collapse">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
              <tr>
                <th className={TH_COMPACT_CLASS}>Nama &amp; NISN</th>
                <th className={TH_COMPACT_CLASS}>Kelas</th>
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
                    colSpan={7}
                    className="px-3 py-7 text-center text-sm text-[#64748B]"
                  >
                    Tidak ada data pengerjaan yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                sortedAttempts.map((attempt) => {
                  const student = getAttemptStudent(attempt);
                  const session = getAttemptSession(attempt);
                  const subject = session
                    ? getSubject(session.subjects)
                    : null;
                  const isSubmitted = Boolean(attempt.submitted_at);

                  return (
                    <tr key={attempt.id} className="hover:bg-slate-50/70">
                      <td className="max-w-[200px] px-3 py-2.5">
                        <p className="truncate text-sm font-bold text-[#0F172A]">
                          {student?.full_name || "-"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                          {student?.nisn || "-"}
                        </p>
                      </td>
                      <td className={`${TD_COMPACT_CLASS} text-xs`}>
                        {student?.class_name || "-"}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold text-[#475569] tabular-nums">
                          {session
                            ? `Sesi ${session.session_number}`
                            : "Sesi -"}
                        </span>
                        <p className="mt-0.5 max-w-[140px] truncate text-[11px] text-[#64748B]">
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
                      <td
                        className={`${TD_COMPACT_CLASS} text-xs text-[#475569] tabular-nums`}
                      >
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
  );
}
