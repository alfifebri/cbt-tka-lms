"use client";

import { useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Plus,
  Search,
  Upload,
  Users,
  X,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import { supabase } from "@/lib/supabase";
import type { Profile, School } from "@/types/database";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  SEARCH_INPUT_CLASS,
  SELECT_CLASS,
  TABLE_WRAP_CLASS,
  TD_CLASS,
  TH_CLASS,
  formatKloter,
  getStudentSchoolName,
  type NotifyAdmin,
} from "./admin-utils";

interface ParticipantsTabProps {
  schools: School[];
  students: Profile[];
  onChanged: () => Promise<void> | void;
  notify: NotifyAdmin;
}

interface ImportPreviewRow {
  row: number;
  full_name: string;
  nisn: string;
  class_name: string;
  npsn: string;
  assigned_session: number | null;
  kloter_raw: string;
  password: string;
  errors: string[];
}

interface ImportResult {
  created: number;
  skipped: number;
  errors: Array<{ row: number; nisn: string; message: string }>;
}

const KLOTER_SELECT_CLASS =
  "h-9 w-[112px] rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs font-bold text-[#0F172A] shadow-[0_2px_0_0_#E2E8F0] outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 disabled:cursor-not-allowed disabled:opacity-60";

export default function ParticipantsTab({
  schools,
  students,
  onChanged,
  notify,
}: ParticipantsTabProps) {
  const [schoolName, setSchoolName] = useState("");
  const [schoolNpsn, setSchoolNpsn] = useState("");
  const [schoolAddress, setSchoolAddress] = useState("");
  const [schoolError, setSchoolError] = useState<string | null>(null);
  const [savingSchool, setSavingSchool] = useState(false);

  const [importRows, setImportRows] = useState<ImportPreviewRow[]>([]);
  const [importFileName, setImportFileName] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [parseLoading, setParseLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [studentSearch, setStudentSearch] = useState("");
  const [schoolFilter, setSchoolFilter] = useState("all");
  const [kloterFilter, setKloterFilter] = useState<
    "all" | "1" | "2" | "open"
  >("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [studentFormOpen, setStudentFormOpen] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [studentNisn, setStudentNisn] = useState("");
  const [studentClassName, setStudentClassName] = useState("");
  const [studentNpsn, setStudentNpsn] = useState("");
  const [studentSession, setStudentSession] = useState<"" | "1" | "2">("");
  const [studentPassword, setStudentPassword] = useState("");
  const [showStudentPassword, setShowStudentPassword] = useState(false);
  const [studentFormError, setStudentFormError] = useState<string | null>(null);
  const [studentSuccess, setStudentSuccess] = useState<string | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);

  const validRows = useMemo(
    () => importRows.filter((row) => row.errors.length === 0),
    [importRows]
  );
  const invalidRowCount = importRows.length - validRows.length;

  const filteredStudents = useMemo(() => {
    const query = studentSearch.trim().toLowerCase();
    return students.filter((student) => {
      if (query) {
        const nameMatch = student.full_name?.toLowerCase().includes(query);
        const nisnMatch = (student.nisn ?? "").toLowerCase().includes(query);
        if (!nameMatch && !nisnMatch) return false;
      }
      if (schoolFilter !== "all" && student.school_id !== schoolFilter) {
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
  }, [students, studentSearch, schoolFilter, kloterFilter]);

  async function handleSchoolSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingSchool) return;
    setSchoolError(null);

    const name = schoolName.trim();
    const npsn = schoolNpsn.trim();
    const address = schoolAddress.trim();

    if (!name) {
      setSchoolError("Nama sekolah wajib diisi.");
      return;
    }
    if (!npsn) {
      setSchoolError("NPSN sekolah wajib diisi.");
      return;
    }
    if (schools.some((school) => (school.npsn ?? "").trim() === npsn)) {
      setSchoolError("NPSN tersebut sudah terdaftar pada sekolah lain.");
      return;
    }

    setSavingSchool(true);
    try {
      const { error } = await supabase.from("schools").insert({
        name,
        npsn,
        address: address || null,
      });

      if (error) {
        setSchoolError(
          `Sekolah gagal ditambahkan: ${error.message || "terjadi kesalahan pada server."}`
        );
        return;
      }

      setSchoolName("");
      setSchoolNpsn("");
      setSchoolAddress("");
      notify("success", "Sekolah baru berhasil ditambahkan.");
      await onChanged();
    } catch {
      setSchoolError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setSavingSchool(false);
    }
  }

  function handleDownloadTemplate() {
    const sampleNpsn = schools[0]?.npsn?.trim() || "20123456";
    const worksheet = XLSX.utils.aoa_to_sheet([
      ["full_name", "nisn", "class_name", "npsn", "assigned_session", "password"],
      ["Budi Santoso", "0012345678", "6A", sampleNpsn, 1, "rahasia123"],
      ["Siti Aminah", "0012345679", "6B", sampleNpsn, "", "rahasia123"],
    ]);
    worksheet["!cols"] = [
      { wch: 24 },
      { wch: 16 },
      { wch: 12 },
      { wch: 14 },
      { wch: 18 },
      { wch: 16 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Template Peserta");
    XLSX.writeFile(workbook, "template-import-peserta-tka.xlsx");
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setImportError(null);
    setImportResult(null);
    setImportFileName(file.name);
    setParseLoading(true);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setImportRows([]);
        setImportError("File tidak memiliki sheet data.");
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        sheet,
        { defval: "", raw: false }
      );

      if (rawRows.length === 0) {
        setImportRows([]);
        setImportError(
          "File kosong. Tidak ada baris peserta yang dapat dibaca."
        );
        return;
      }

      const registeredNpsn = new Set(
        schools
          .map((school) => (school.npsn ?? "").trim())
          .filter((value) => value.length > 0)
      );
      const seenNisn = new Map<string, number>();

      const preview: ImportPreviewRow[] = rawRows.map((raw, index) => {
        const normalized: Record<string, string> = {};
        for (const [key, value] of Object.entries(raw)) {
          const cleanKey = key.trim().toLowerCase();
          const cleanValue =
            typeof value === "string"
              ? value.trim()
              : String(value ?? "").trim();
          normalized[cleanKey] = cleanValue;
        }

        const full_name = normalized.full_name ?? "";
        const nisn = normalized.nisn ?? "";
        const class_name = normalized.class_name ?? "";
        const npsn = normalized.npsn ?? "";
        const kloterRaw = normalized.assigned_session ?? "";
        const password = normalized.password ?? "";
        const rowNumber = index + 2;
        const errors: string[] = [];

        if (!full_name) errors.push("Nama lengkap wajib diisi.");

        if (!nisn) {
          errors.push("NISN wajib diisi.");
        } else if (!/^\d+$/.test(nisn)) {
          errors.push("NISN harus berupa angka.");
        } else if (seenNisn.has(nisn)) {
          errors.push(
            `NISN duplikat di file (sudah muncul di baris ${seenNisn.get(nisn)}).`
          );
        } else {
          seenNisn.set(nisn, rowNumber);
        }

        if (!npsn) {
          errors.push("NPSN sekolah wajib diisi.");
        } else if (!registeredNpsn.has(npsn)) {
          errors.push("NPSN belum terdaftar di data sekolah.");
        }

        let assigned_session: number | null = null;
        if (kloterRaw !== "") {
          const parsed = Number(kloterRaw);
          if (parsed === 1 || parsed === 2) {
            assigned_session = parsed;
          } else {
            errors.push("Kloter harus kosong, 1, atau 2.");
          }
        }

        if (password.length < 6) {
          errors.push("Kata sandi minimal 6 karakter.");
        }

        return {
          row: rowNumber,
          full_name,
          nisn,
          class_name,
          npsn,
          assigned_session,
          kloter_raw: kloterRaw,
          password,
          errors,
        };
      });

      setImportRows(preview);
    } catch {
      setImportRows([]);
      setImportError(
        "File gagal dibaca. Pastikan format file .xlsx, .xls, atau .csv valid."
      );
    } finally {
      setParseLoading(false);
    }
  }

  function clearImportPreview() {
    if (importing) return;
    setImportRows([]);
    setImportFileName("");
    setImportError(null);
  }

  async function handleImport() {
    if (importing) return;
    if (validRows.length === 0) {
      setImportError("Tidak ada baris valid yang siap diimpor.");
      return;
    }

    setImporting(true);
    setImportError(null);
    setImportResult(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (!token) {
        setImportError("Sesi admin tidak ditemukan. Silakan masuk kembali.");
        return;
      }

      const response = await fetch("/api/admin/import-students", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          students: validRows.map((row) => ({
            full_name: row.full_name,
            nisn: row.nisn,
            class_name: row.class_name,
            npsn: row.npsn,
            assigned_session: row.assigned_session,
            password: row.password,
          })),
        }),
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof (payload as { error: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Import gagal diproses oleh server.";
        setImportError(message);
        return;
      }

      const result = payload as ImportResult | null;
      if (
        !result ||
        typeof result.created !== "number" ||
        typeof result.skipped !== "number" ||
        !Array.isArray(result.errors)
      ) {
        setImportError("Respons server tidak valid.");
        return;
      }

      setImportResult(result);
      setImportRows([]);
      setImportFileName("");
      notify(
        result.created > 0 || result.skipped > 0 ? "success" : "info",
        `Import selesai: ${result.created} akun baru, ${result.skipped} akun sudah ada, ${result.errors.length} baris gagal.`
      );
      await onChanged();
    } catch {
      setImportError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setImporting(false);
    }
  }

  function resetStudentForm() {
    setStudentName("");
    setStudentNisn("");
    setStudentClassName("");
    setStudentNpsn("");
    setStudentSession("");
    setStudentPassword("");
    setShowStudentPassword(false);
    setStudentFormError(null);
  }

  function handleToggleStudentForm() {
    if (savingStudent) return;
    const nextOpen = !studentFormOpen;
    setStudentFormOpen(nextOpen);
    setStudentFormError(null);
    if (nextOpen) {
      setStudentSuccess(null);
    } else {
      resetStudentForm();
    }
  }

  function handleCancelStudentForm() {
    if (savingStudent) return;
    resetStudentForm();
    setStudentFormOpen(false);
  }

  async function handleAddStudentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingStudent) return;
    setStudentFormError(null);
    setStudentSuccess(null);

    const fullName = studentName.trim();
    const nisn = studentNisn.trim();
    const className = studentClassName.trim();
    const npsn = studentNpsn.trim();
    const password = studentPassword;
    const assignedSession =
      studentSession === "" ? null : Number(studentSession);

    if (!fullName) {
      setStudentFormError("Nama lengkap wajib diisi.");
      return;
    }
    if (!nisn) {
      setStudentFormError("NISN wajib diisi.");
      return;
    }
    if (!/^\d+$/.test(nisn)) {
      setStudentFormError("NISN harus berupa angka.");
      return;
    }
    if (!className) {
      setStudentFormError("Kelas wajib diisi.");
      return;
    }
    if (
      !npsn ||
      !schools.some((school) => (school.npsn ?? "").trim() === npsn)
    ) {
      setStudentFormError("Pilih sekolah terdaftar terlebih dahulu.");
      return;
    }
    if (password.length < 6) {
      setStudentFormError("Password awal minimal 6 karakter.");
      return;
    }

    setSavingStudent(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (!token) {
        setStudentFormError(
          "Sesi admin tidak ditemukan. Silakan masuk kembali."
        );
        return;
      }

      const response = await fetch("/api/admin/import-students", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          students: [
            {
              full_name: fullName,
              nisn,
              class_name: className,
              npsn,
              assigned_session: assignedSession,
              password,
            },
          ],
        }),
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof (payload as { error: unknown }).error === "string"
            ? (payload as { error: string }).error
            : response.status === 503
              ? "Layanan tambah siswa sedang tidak tersedia. Coba lagi beberapa saat lagi."
              : "Tambah siswa gagal diproses oleh server.";
        setStudentFormError(message);
        return;
      }

      const result = payload as ImportResult | null;
      if (
        !result ||
        typeof result.created !== "number" ||
        typeof result.skipped !== "number" ||
        !Array.isArray(result.errors)
      ) {
        setStudentFormError("Respons server tidak valid.");
        return;
      }

      if (result.created > 0) {
        const successMessage = `Siswa ${fullName} berhasil ditambahkan. Login memakai NISN ${nisn} (${nisn}@siswa.tka.local).`;
        setStudentSuccess(successMessage);
        notify(
          "success",
          `Siswa ${fullName} berhasil ditambahkan (NISN ${nisn}).`
        );
        resetStudentForm();
        setStudentFormOpen(false);
        await onChanged();
        return;
      }

      if (result.skipped > 0 || result.errors.length > 0) {
        const serverMessages = result.errors
          .map((item) => item.message?.trim() ?? "")
          .filter(Boolean);
        let message = serverMessages.join(" ");
        if (result.skipped > 0) {
          message = `NISN ${nisn} sudah terdaftar. Akun dan profil siswa yang ada telah diperbarui.`;
          if (serverMessages.length > 0) {
            message = `${message} ${serverMessages.join(" ")}`;
          }
          await onChanged();
        } else if (!message) {
          message = "Data siswa gagal disimpan.";
        }
        setStudentFormError(message);
        return;
      }

      setStudentFormError("Data siswa tidak diproses oleh server. Coba lagi.");
    } catch {
      setStudentFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setSavingStudent(false);
    }
  }

  async function handleKloterChange(student: Profile, value: string) {
    if (updatingId) return;
    const nextValue = value === "" ? null : Number(value);
    if (nextValue !== null && nextValue !== 1 && nextValue !== 2) return;

    setUpdatingId(student.id);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ assigned_session: nextValue })
        .eq("id", student.id);

      if (error) {
        notify(
          "error",
          `Kloter siswa gagal diperbarui: ${error.message || "terjadi kesalahan."}`
        );
        return;
      }

      notify(
        "success",
        nextValue === null
          ? `Kloter ${student.full_name} dibuka untuk semua sesi.`
          : `Kloter ${student.full_name} diatur ke Sesi ${nextValue}.`
      );
      await onChanged();
    } catch {
      notify(
        "error",
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
          Peserta &amp; Sekolah
        </h2>
        <p className="mt-0.5 text-sm text-[#64748B]">
          Kelola data sekolah, import akun peserta massal, dan atur kloter sesi
          tiap siswa.
        </p>
      </div>

      <section className="space-y-4">
        <TactileCard className="p-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-[#2563EB] shadow-[0_2px_0_0_#BFDBFE]">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                Tambah Sekolah
              </h3>
              <p className="text-[11px] text-[#64748B]">
                NPSN dipakai untuk mencocokkan import peserta.
              </p>
            </div>
          </div>

          <form onSubmit={handleSchoolSubmit} className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="school-name" className={LABEL_CLASS}>
                  Nama Sekolah
                </label>
                <input
                  id="school-name"
                  type="text"
                  value={schoolName}
                  onChange={(event) => setSchoolName(event.target.value)}
                  placeholder="Contoh: SD Negeri 01 Menteng"
                  className={INPUT_CLASS}
                  disabled={savingSchool}
                />
              </div>
              <div>
                <label htmlFor="school-npsn" className={LABEL_CLASS}>
                  NPSN
                </label>
                <input
                  id="school-npsn"
                  type="text"
                  inputMode="numeric"
                  value={schoolNpsn}
                  onChange={(event) => setSchoolNpsn(event.target.value)}
                  placeholder="Contoh: 20123456"
                  className={INPUT_CLASS}
                  disabled={savingSchool}
                />
              </div>
              <div>
                <label htmlFor="school-address" className={LABEL_CLASS}>
                  Alamat{" "}
                  <span className="font-semibold text-[#94A3B8]">
                    (opsional)
                  </span>
                </label>
                <input
                  id="school-address"
                  type="text"
                  value={schoolAddress}
                  onChange={(event) => setSchoolAddress(event.target.value)}
                  placeholder="Alamat sekolah"
                  className={INPUT_CLASS}
                  disabled={savingSchool}
                />
              </div>
            </div>

            {schoolError ? (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{schoolError}</span>
              </div>
            ) : null}

            <div className="flex justify-end">
              <TactileButton
                type="submit"
                size="sm"
                className="w-auto"
                loading={savingSchool}
              >
                {savingSchool ? null : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                Tambah Sekolah
              </TactileButton>
            </div>
          </form>
        </TactileCard>

        <div className="min-w-0">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                Sekolah Terdaftar
              </h3>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
                <Building2 className="h-3 w-3" aria-hidden="true" />
                {schools.length} sekolah
              </span>
            </div>

            {schools.length === 0 ? (
              <TactileCard className="flex flex-col items-center justify-center px-6 py-7 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
                  <Building2 className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
                  Belum ada sekolah terdaftar
                </p>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
                  Tambahkan sekolah terlebih dahulu sebelum mengimpor akun
                  peserta didik.
                </p>
              </TactileCard>
            ) : (
              <div className={`${TABLE_WRAP_CLASS} max-h-72 overflow-y-auto`}>
                <table className="w-full min-w-[560px] border-collapse">
                  <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                    <tr>
                      <th className={`${TH_CLASS} w-12`}>No</th>
                      <th className={TH_CLASS}>Nama Sekolah</th>
                      <th className={TH_CLASS}>NPSN</th>
                      <th className={TH_CLASS}>Alamat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {schools.map((school, index) => (
                      <tr key={school.id}>
                        <td className={`${TD_CLASS} text-[#64748B] tabular-nums`}>
                          {index + 1}
                        </td>
                        <td className={`${TD_CLASS} font-bold text-[#0F172A]`}>
                          {school.name}
                        </td>
                        <td className={`${TD_CLASS} tabular-nums`}>
                          {school.npsn || "-"}
                        </td>
                        <td className="max-w-[280px] truncate px-4 py-3 text-sm text-[#475569]">
                          {school.address || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </div>
      </section>

      <section>
        <TactileCard className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-[#059669] shadow-[0_2px_0_0_#A7F3D0]">
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                  Import Peserta Massal
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-[#64748B]">
                  Unggah file Excel atau CSV dengan kolom{" "}
                  <span className="font-semibold text-[#475569]">
                    full_name, nisn, class_name, npsn, assigned_session,
                    password
                  </span>
                  . Akun login dibuat otomatis dengan email{" "}
                  <span className="font-semibold text-[#475569]">
                    &lt;nisn&gt;@siswa.tka.local
                  </span>
                  .
                </p>
              </div>
            </div>

            <TactileButton
              variant="neutral"
              size="sm"
              onClick={handleDownloadTemplate}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Unduh Template
            </TactileButton>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="sr-only"
              id="import-file-input"
            />
            <TactileButton
              variant="neutral"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              loading={parseLoading}
              disabled={importing}
            >
              {parseLoading ? null : (
                <Upload className="h-4 w-4" aria-hidden="true" />
              )}
              Pilih File Excel / CSV
            </TactileButton>
            {importFileName ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#475569]">
                <FileSpreadsheet
                  className="h-3.5 w-3.5 text-[#059669]"
                  aria-hidden="true"
                />
                {importFileName}
              </span>
            ) : (
              <span className="text-xs text-[#64748B]">
                Format didukung: .xlsx, .xls, .csv
              </span>
            )}
          </div>

          {importError ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{importError}</span>
            </div>
          ) : null}

          {importRows.length > 0 ? (
            <div className="mt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-bold text-emerald-800 tabular-nums">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {validRows.length} baris valid
                  </span>
                  {invalidRowCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1 font-bold text-red-700 tabular-nums">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      {invalidRowCount} baris bermasalah
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <TactileButton
                    variant="neutral"
                    size="sm"
                    onClick={clearImportPreview}
                    disabled={importing}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Batalkan
                  </TactileButton>
                  <TactileButton
                    size="sm"
                    onClick={handleImport}
                    loading={importing}
                    disabled={validRows.length === 0}
                  >
                    {importing ? null : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Proses Import ke Server
                    {validRows.length > 0 ? ` (${validRows.length})` : ""}
                  </TactileButton>
                </div>
              </div>

              <div className={`${TABLE_WRAP_CLASS} max-h-80 overflow-y-auto`}>
                <table className="w-full min-w-[760px] border-collapse">
                  <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                    <tr>
                      <th className={`${TH_CLASS} w-14`}>Baris</th>
                      <th className={TH_CLASS}>Nama &amp; NISN</th>
                      <th className={TH_CLASS}>Kelas</th>
                      <th className={TH_CLASS}>NPSN</th>
                      <th className={TH_CLASS}>Kloter</th>
                      <th className={TH_CLASS}>Status Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {importRows.map((row) => (
                      <tr
                        key={`${row.row}-${row.nisn}`}
                        className={
                          row.errors.length > 0 ? "bg-red-50/60" : undefined
                        }
                      >
                        <td className={`${TD_CLASS} text-[#64748B] tabular-nums`}>
                          {row.row}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <p className="font-bold text-[#0F172A]">
                            {row.full_name || "-"}
                          </p>
                          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                            {row.nisn || "-"}
                          </p>
                        </td>
                        <td className={TD_CLASS}>{row.class_name || "-"}</td>
                        <td className={`${TD_CLASS} tabular-nums`}>
                          {row.npsn || "-"}
                        </td>
                        <td className={TD_CLASS}>
                          {row.assigned_session !== null
                            ? formatKloter(row.assigned_session)
                            : row.kloter_raw
                              ? row.kloter_raw
                              : "Terbuka"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {row.errors.length === 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-bold text-emerald-800">
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Valid
                            </span>
                          ) : (
                            <ul className="space-y-1 text-red-700">
                              {row.errors.map((message) => (
                                <li key={message} className="leading-snug">
                                  • {message}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {importResult ? (
            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                  Hasil Import
                </h4>
                <button
                  type="button"
                  onClick={() => setImportResult(null)}
                  aria-label="Tutup hasil import"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[2px] active:shadow-none"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-emerald-800 tabular-nums">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {importResult.created} akun baru
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-blue-800 tabular-nums">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {importResult.skipped} akun sudah ada
                </span>
                {importResult.errors.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-red-700 tabular-nums">
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {importResult.errors.length} baris gagal
                  </span>
                ) : null}
              </div>
              {importResult.errors.length > 0 ? (
                <ul className="mt-3 space-y-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
                  {importResult.errors.map((item, index) => (
                    <li key={`${item.row}-${item.nisn}-${index}`}>
                      Data #{item.row}
                      {item.nisn ? ` • NISN ${item.nisn}` : ""}: {item.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </TactileCard>
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
              Daftar Peserta Didik
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Tambah siswa satu per satu atau ubah kloter langsung melalui
              dropdown pada baris siswa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-bold text-[#475569] tabular-nums shadow-[0_2px_0_0_#E2E8F0]">
              {filteredStudents.length} dari {students.length} siswa
            </span>
            <TactileButton
              size="sm"
              onClick={handleToggleStudentForm}
              aria-expanded={studentFormOpen}
              disabled={savingStudent}
            >
              {studentFormOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              {studentFormOpen ? "Tutup Form" : "Tambah Siswa"}
            </TactileButton>
          </div>
        </div>

        {studentSuccess ? (
          <div className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-800">
            <div className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{studentSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setStudentSuccess(null)}
              aria-label="Tutup pesan sukses"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-emerald-700 transition hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {studentFormOpen ? (
          <TactileCard className="mt-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                  Tambah Siswa Manual
                </h4>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#64748B]">
                  Akun login siswa dibuat otomatis dengan email{" "}
                  <span className="font-semibold text-[#475569]">
                    &lt;nisn&gt;@siswa.tka.local
                  </span>
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelStudentForm}
                disabled={savingStudent}
                aria-label="Tutup form tambah siswa"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[2px] active:shadow-none disabled:opacity-60"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAddStudentSubmit} className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label htmlFor="student-full-name" className={LABEL_CLASS}>
                    Nama Lengkap
                  </label>
                  <input
                    id="student-full-name"
                    type="text"
                    value={studentName}
                    onChange={(event) => setStudentName(event.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className={INPUT_CLASS}
                    disabled={savingStudent}
                  />
                </div>

                <div>
                  <label htmlFor="student-nisn" className={LABEL_CLASS}>
                    NISN
                  </label>
                  <input
                    id="student-nisn"
                    type="text"
                    inputMode="numeric"
                    value={studentNisn}
                    onChange={(event) =>
                      setStudentNisn(event.target.value.replace(/\D/g, ""))
                    }
                    placeholder="Contoh: 0012345678"
                    className={INPUT_CLASS}
                    disabled={savingStudent}
                    autoComplete="off"
                  />
                  <p className="mt-1 text-[11px] leading-snug text-[#64748B]">
                    Login memakai &lt;nisn&gt;@siswa.tka.local
                  </p>
                </div>

                <div>
                  <label htmlFor="student-class-name" className={LABEL_CLASS}>
                    Kelas
                  </label>
                  <input
                    id="student-class-name"
                    type="text"
                    value={studentClassName}
                    onChange={(event) =>
                      setStudentClassName(event.target.value)
                    }
                    placeholder="Contoh: 6A"
                    className={INPUT_CLASS}
                    disabled={savingStudent}
                  />
                </div>

                <div>
                  <label htmlFor="student-school" className={LABEL_CLASS}>
                    Sekolah
                  </label>
                  <select
                    id="student-school"
                    value={studentNpsn}
                    onChange={(event) => setStudentNpsn(event.target.value)}
                    className={SELECT_CLASS}
                    disabled={savingStudent}
                  >
                    <option value="">Pilih sekolah</option>
                    {schools.map((school) => {
                      const npsn = (school.npsn ?? "").trim();
                      if (!npsn) return null;
                      return (
                        <option key={school.id} value={npsn}>
                          {school.name} ({npsn})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="student-session" className={LABEL_CLASS}>
                    Kloter Sesi
                  </label>
                  <select
                    id="student-session"
                    value={studentSession}
                    onChange={(event) =>
                      setStudentSession(
                        event.target.value as "" | "1" | "2"
                      )
                    }
                    className={SELECT_CLASS}
                    disabled={savingStudent}
                  >
                    <option value="">Mode Terbuka (Semua Sesi)</option>
                    <option value="1">Sesi 1</option>
                    <option value="2">Sesi 2</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="student-password" className={LABEL_CLASS}>
                    Password Awal
                  </label>
                  <div className="relative">
                    <input
                      id="student-password"
                      type={showStudentPassword ? "text" : "password"}
                      value={studentPassword}
                      onChange={(event) =>
                        setStudentPassword(event.target.value)
                      }
                      placeholder="Minimal 6 karakter"
                      className={`${INPUT_CLASS} pr-10`}
                      disabled={savingStudent}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowStudentPassword((prev) => !prev)
                      }
                      disabled={savingStudent}
                      aria-label={
                        showStudentPassword
                          ? "Sembunyikan password"
                          : "Lihat password"
                      }
                      aria-pressed={showStudentPassword}
                      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-slate-100 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 disabled:opacity-60"
                    >
                      {showStudentPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {studentFormError ? (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{studentFormError}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <TactileButton
                  type="button"
                  variant="neutral"
                  size="sm"
                  className="w-auto"
                  onClick={handleCancelStudentForm}
                  disabled={savingStudent}
                >
                  Batal
                </TactileButton>
                <TactileButton
                  type="submit"
                  size="sm"
                  className="w-auto"
                  loading={savingStudent}
                  disabled={savingStudent}
                >
                  {savingStudent ? null : (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  )}
                  {savingStudent ? "Menyimpan..." : "Simpan Siswa"}
                </TactileButton>
              </div>
            </form>
          </TactileCard>
        ) : null}

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_200px_170px]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={studentSearch}
              onChange={(event) => setStudentSearch(event.target.value)}
              placeholder="Cari nama atau NISN..."
              aria-label="Cari peserta"
              className={SEARCH_INPUT_CLASS}
            />
          </div>
          <select
            value={schoolFilter}
            onChange={(event) => setSchoolFilter(event.target.value)}
            aria-label="Filter sekolah"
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
            value={kloterFilter}
            onChange={(event) =>
              setKloterFilter(
                event.target.value as "all" | "1" | "2" | "open"
              )
            }
            aria-label="Filter kloter"
            className={SELECT_CLASS}
          >
            <option value="all">Semua Kloter</option>
            <option value="1">Sesi 1</option>
            <option value="2">Sesi 2</option>
            <option value="open">Terbuka</option>
          </select>
        </div>

        {students.length === 0 ? (
          <TactileCard className="mt-3 flex flex-col items-center justify-center px-6 py-7 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
              <Users className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <p className="mt-2.5 text-sm font-bold text-[#0F172A]">
              Belum ada peserta didik
            </p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
              Gunakan import massal di atas untuk menambahkan akun siswa.
            </p>
          </TactileCard>
        ) : (
          <div className={`${TABLE_WRAP_CLASS} mt-3 max-h-[460px] overflow-y-auto`}>
            <table className="w-full min-w-[760px] border-collapse">
              <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                <tr>
                  <th className={TH_CLASS}>Nama Siswa</th>
                  <th className={TH_CLASS}>NISN</th>
                  <th className={TH_CLASS}>Sekolah</th>
                  <th className={TH_CLASS}>Kelas</th>
                  <th className={TH_CLASS}>Kloter Sesi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-7 text-center text-sm text-[#64748B]"
                    >
                      Tidak ada siswa yang cocok dengan pencarian atau filter.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student) => {
                    const kloterValue =
                      student.assigned_session === 1 ||
                      student.assigned_session === 2
                        ? String(student.assigned_session)
                        : "";
                    return (
                      <tr key={student.id}>
                        <td className={`${TD_CLASS} font-bold text-[#0F172A]`}>
                          {student.full_name || "-"}
                        </td>
                        <td className={`${TD_CLASS} tabular-nums`}>
                          {student.nisn || "-"}
                        </td>
                        <td className={`${TD_CLASS} text-[#475569]`}>
                          {getStudentSchoolName(student)}
                        </td>
                        <td className={TD_CLASS}>
                          {student.class_name || "-"}
                        </td>
                        <td className={TD_CLASS}>
                          <select
                            value={kloterValue}
                            onChange={(event) =>
                              handleKloterChange(student, event.target.value)
                            }
                            disabled={Boolean(updatingId)}
                            aria-label={`Kloter sesi ${student.full_name}`}
                            className={KLOTER_SELECT_CLASS}
                          >
                            <option value="">Terbuka</option>
                            <option value="1">Sesi 1</option>
                            <option value="2">Sesi 2</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
