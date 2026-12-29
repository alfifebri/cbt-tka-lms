"use client";

import { useMemo, useState } from "react";
import { Search, Users } from "lucide-react";
import TactileCard from "@/components/ui/TactileCard";
import type { Profile } from "@/types/database";
import {
  SEARCH_INPUT_CLASS,
  SELECT_CLASS,
  TABLE_WRAP_CLASS,
  TD_COMPACT_CLASS,
  TH_COMPACT_CLASS,
  formatKloter,
} from "./sekolah-utils";

interface SchoolStudentsTabProps {
  students: Profile[];
}

function kloterBadgeClass(value: number | null | undefined): string {
  if (value === 1) return "border-blue-200 bg-blue-50 text-blue-700";
  if (value === 2) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  return "border-slate-200 bg-slate-50 text-slate-600";
}

export default function SchoolStudentsTab({
  students,
}: SchoolStudentsTabProps) {
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [kloterFilter, setKloterFilter] = useState<"all" | "1" | "2" | "open">(
    "all"
  );

  const classOptions = useMemo(() => {
    const values = new Set<string>();
    for (const student of students) {
      const className = student.class_name?.trim();
      if (className) values.add(className);
    }
    return Array.from(values).sort((first, second) =>
      first.localeCompare(second, "id")
    );
  }, [students]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students.filter((student) => {
      if (query) {
        const nameMatch = student.full_name?.toLowerCase().includes(query);
        const nisnMatch = (student.nisn ?? "").toLowerCase().includes(query);
        if (!nameMatch && !nisnMatch) return false;
      }
      if (classFilter !== "all" && (student.class_name ?? "") !== classFilter) {
        return false;
      }
      if (kloterFilter === "1" && student.assigned_session !== 1) return false;
      if (kloterFilter === "2" && student.assigned_session !== 2) return false;
      if (
        kloterFilter === "open" &&
        (student.assigned_session === 1 || student.assigned_session === 2)
      ) {
        return false;
      }
      return true;
    });
  }, [students, search, classFilter, kloterFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
            Daftar Siswa
          </h2>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Seluruh siswa yang terdaftar di sekolah Anda beserta kloter sesinya.
          </p>
        </div>
        <span className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
          {filteredStudents.length} dari {students.length} siswa
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_150px_150px]">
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
            aria-label="Cari siswa sekolah"
            className={SEARCH_INPUT_CLASS}
          />
        </div>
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
        <select
          value={kloterFilter}
          onChange={(event) =>
            setKloterFilter(event.target.value as "all" | "1" | "2" | "open")
          }
          aria-label="Filter kloter sesi"
          className={SELECT_CLASS}
        >
          <option value="all">Semua Kloter</option>
          <option value="1">Sesi 1</option>
          <option value="2">Sesi 2</option>
          <option value="open">Terbuka</option>
        </select>
      </div>

      {students.length === 0 ? (
        <TactileCard className="flex flex-col items-center justify-center px-6 py-7 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
            <Users className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
            Belum ada siswa terdaftar
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Siswa yang ditambahkan admin untuk sekolah Anda akan tampil di sini.
          </p>
        </TactileCard>
      ) : (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full min-w-[640px] border-collapse">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
              <tr>
                <th className={TH_COMPACT_CLASS}>Nama Siswa</th>
                <th className={TH_COMPACT_CLASS}>NISN</th>
                <th className={TH_COMPACT_CLASS}>Kelas</th>
                <th className={TH_COMPACT_CLASS}>Kloter Sesi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-7 text-center text-sm text-[#64748B]"
                  >
                    Tidak ada siswa yang cocok dengan pencarian atau filter.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 text-sm font-bold text-[#0F172A]">
                      {student.full_name || "-"}
                    </td>
                    <td className={`${TD_COMPACT_CLASS} tabular-nums`}>
                      {student.nisn || "-"}
                    </td>
                    <td className={`${TD_COMPACT_CLASS} text-xs`}>
                      {student.class_name || "-"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${kloterBadgeClass(
                          student.assigned_session
                        )}`}
                      >
                        {formatKloter(student.assigned_session)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
