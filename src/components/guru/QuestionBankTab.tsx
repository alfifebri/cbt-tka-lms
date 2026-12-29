"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import { supabase } from "@/lib/supabase";
import type { Question, Subject } from "@/types/database";
import {
  DIFFICULTY_OPTIONS,
  INPUT_CLASS,
  LABEL_CLASS,
  SEARCH_INPUT_CLASS,
  SELECT_CLASS,
  TABLE_WRAP_CLASS,
  TD_COMPACT_CLASS,
  TH_COMPACT_CLASS,
  difficultyBadgeClass,
  getSubject,
  normalizeDifficulty,
  translateDifficulty,
  type DifficultyValue,
  type NotifyAdmin,
} from "./guru-utils";

interface QuestionBankTabProps {
  questions: Question[];
  subjects: Subject[];
  userId: string;
  onChanged: () => Promise<void> | void;
  notify: NotifyAdmin;
}

const OPTION_KEYS = ["A", "B", "C", "D"] as const;
type OptionKey = (typeof OPTION_KEYS)[number];

const QUESTION_IMAGE_BUCKET = "question-images";
const QUESTION_IMAGE_PUBLIC_MARKER = `/storage/v1/object/public/${QUESTION_IMAGE_BUCKET}/`;
const QUESTION_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";
const QUESTION_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"];
const QUESTION_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const IMPORT_HEADERS = [
  "mata_pelajaran",
  "tingkat_kesulitan",
  "teks_soal",
  "opsi_a",
  "opsi_b",
  "opsi_c",
  "opsi_d",
  "kunci_jawaban",
  "pembahasan",
  "url_gambar",
] as const;

interface ImportQuestionRow {
  row: number;
  subjectId: string | null;
  subjectName: string;
  difficulty: DifficultyValue | null;
  difficultyRaw: string;
  questionText: string;
  options: OptionDraft[];
  correctKey: OptionKey | null;
  correctKeyRaw: string;
  explanation: string;
  imageUrl: string;
  errors: string[];
}

interface OptionDraft {
  key: OptionKey;
  text: string;
}

function emptyOptions(): OptionDraft[] {
  return OPTION_KEYS.map((key) => ({ key, text: "" }));
}

function normalizeOptions(value: unknown): OptionDraft[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  const list = Array.isArray(raw) ? raw : [];
  return OPTION_KEYS.map((key) => {
    const found = list.find((item) => {
      if (!item || typeof item !== "object") return false;
      const record = item as { key?: unknown; text?: unknown };
      return String(record.key ?? "").toUpperCase() === key;
    }) as { text?: unknown } | undefined;
    return { key, text: typeof found?.text === "string" ? found.text : "" };
  });
}

function normalizeCorrectKey(value: unknown): OptionKey {
  const key = String(value ?? "").trim().toUpperCase();
  return OPTION_KEYS.includes(key as OptionKey) ? (key as OptionKey) : "A";
}

function sanitizeFileName(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "gambar-soal";
}

function buildQuestionImagePath(userId: string, fileName: string): string {
  return `${userId}/${Date.now()}-${sanitizeFileName(fileName)}`;
}

function extractQuestionImagePath(url: string): string | null {
  const index = url.indexOf(QUESTION_IMAGE_PUBLIC_MARKER);
  if (index === -1) return null;
  const raw = url.slice(index + QUESTION_IMAGE_PUBLIC_MARKER.length).split("?")[0];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

async function removeQuestionImageBestEffort(path: string): Promise<void> {
  try {
    await supabase.storage.from(QUESTION_IMAGE_BUCKET).remove([path]);
  } catch {
    return;
  }
}

function validateQuestionImageFile(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = file.type.toLowerCase();
  const allowedMime = [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
  ];
  if (!allowedMime.includes(mime) && !QUESTION_IMAGE_EXTENSIONS.includes(ext)) {
    return "Format gambar harus JPG, PNG, WEBP, atau GIF.";
  }
  if (file.size === 0) {
    return "File gambar kosong atau tidak valid.";
  }
  if (file.size > QUESTION_IMAGE_MAX_BYTES) {
    return "Ukuran gambar maksimal 5 MB.";
  }
  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseImportRow(
  raw: Record<string, unknown>,
  index: number,
  subjects: Subject[]
): ImportQuestionRow {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const cleanKey = key.trim().toLowerCase();
    const cleanValue =
      typeof value === "string" ? value.trim() : String(value ?? "").trim();
    normalized[cleanKey] = cleanValue;
  }

  const subjectRaw = normalized.mata_pelajaran ?? "";
  const matchedSubject =
    subjects.find(
      (subject) =>
        subject.name.trim().toLowerCase() === subjectRaw.trim().toLowerCase()
    ) ?? null;

  const errors: string[] = [];
  if (!subjectRaw) {
    errors.push("Mata pelajaran wajib diisi.");
  } else if (!matchedSubject) {
    errors.push(`Mata pelajaran "${subjectRaw}" tidak ditemukan di data mapel.`);
  }

  const difficultyRaw = normalized.tingkat_kesulitan ?? "";
  let difficulty: DifficultyValue | null = "medium";
  if (difficultyRaw) {
    const key = difficultyRaw.toLowerCase();
    if (key === "mudah" || key === "easy") {
      difficulty = "easy";
    } else if (key === "sedang" || key === "medium") {
      difficulty = "medium";
    } else if (key === "sulit" || key === "hard") {
      difficulty = "hard";
    } else {
      difficulty = null;
      errors.push(
        `Tingkat kesulitan "${difficultyRaw}" tidak dikenali (gunakan Mudah, Sedang, atau Sulit).`
      );
    }
  }

  const questionText = normalized.teks_soal ?? "";
  if (!questionText) errors.push("Teks soal wajib diisi.");

  const options: OptionDraft[] = OPTION_KEYS.map((key) => ({
    key,
    text: normalized[`opsi_${key.toLowerCase()}`] ?? "",
  }));
  for (const option of options) {
    if (!option.text) errors.push(`Opsi ${option.key} wajib diisi.`);
  }

  const correctKeyRaw = (normalized.kunci_jawaban ?? "").trim().toUpperCase();
  let correctKey: OptionKey | null = null;
  if (!correctKeyRaw) {
    errors.push("Kunci jawaban wajib diisi.");
  } else if (!OPTION_KEYS.includes(correctKeyRaw as OptionKey)) {
    errors.push("Kunci jawaban harus A, B, C, atau D.");
  } else {
    correctKey = correctKeyRaw as OptionKey;
  }

  const imageUrl = normalized.url_gambar ?? "";
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    errors.push("URL gambar harus diawali http:// atau https://.");
  }

  return {
    row: index + 2,
    subjectId: matchedSubject?.id ?? null,
    subjectName: matchedSubject?.name ?? subjectRaw,
    difficulty,
    difficultyRaw,
    questionText,
    options,
    correctKey,
    correctKeyRaw,
    explanation: normalized.pembahasan ?? "",
    imageUrl,
    errors,
  };
}

function downloadQuestionImportTemplate() {
  const worksheet = XLSX.utils.aoa_to_sheet([
    [...IMPORT_HEADERS],
    [
      "Matematika",
      "Mudah",
      "Hasil dari 25 + 17 adalah ...",
      "42",
      "32",
      "40",
      "52",
      "A",
      "Jumlahkan bilangan puluhan dan satuannya.",
      "",
    ],
    [
      "Bahasa Indonesia",
      "Sedang",
      "Ide pokok paragraf tersebut adalah ...",
      "Contoh opsi A",
      "Contoh opsi B",
      "Contoh opsi C",
      "Contoh opsi D",
      "B",
      "Contoh pembahasan singkat.",
      "",
    ],
  ]);
  worksheet["!cols"] = [
    { wch: 20 },
    { wch: 18 },
    { wch: 46 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 16 },
    { wch: 40 },
    { wch: 32 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Template Soal");
  XLSX.writeFile(workbook, "template-import-soal-tka.xlsx");
}

export default function QuestionBankTab({
  questions,
  subjects,
  userId,
  onChanged,
  notify,
}: QuestionBankTabProps) {
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [difficultyFilter, setDifficultyFilter] = useState<"all" | DifficultyValue>(
    "all"
  );
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Question | null>(null);
  const [formSubjectId, setFormSubjectId] = useState("");
  const [formDifficulty, setFormDifficulty] =
    useState<DifficultyValue>("medium");
  const [formText, setFormText] = useState("");
  const [formImageUrl, setFormImageUrl] = useState("");
  const [formOptions, setFormOptions] = useState<OptionDraft[]>(emptyOptions);
  const [formCorrectKey, setFormCorrectKey] = useState<OptionKey>("A");
  const [formExplanation, setFormExplanation] = useState("");
  const [imageMode, setImageMode] = useState<"upload" | "link">("upload");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportQuestionRow[]>([]);
  const [importFileName, setImportFileName] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [importParsing, setImportParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const validImportRows = useMemo(
    () => importRows.filter((row) => row.errors.length === 0),
    [importRows]
  );
  const invalidImportCount = importRows.length - validImportRows.length;

  const formImagePreviewSrc =
    imageMode === "upload"
      ? imagePreview ??
        (/^https?:\/\//i.test(formImageUrl.trim()) ? formImageUrl.trim() : null)
      : /^https?:\/\//i.test(formImageUrl.trim())
        ? formImageUrl.trim()
        : null;

  const filteredQuestions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return questions.filter((question) => {
      if (subjectFilter !== "all" && question.subject_id !== subjectFilter) {
        return false;
      }
      if (
        difficultyFilter !== "all" &&
        normalizeDifficulty(question.difficulty) !== difficultyFilter
      ) {
        return false;
      }
      if (query) {
        const textMatch = question.question_text
          ?.toLowerCase()
          .includes(query);
        const options = normalizeOptions(question.options);
        const optionMatch = options.some((option) =>
          option.text.toLowerCase().includes(query)
        );
        if (!textMatch && !optionMatch) return false;
      }
      return true;
    });
  }, [questions, subjectFilter, difficultyFilter, search]);

  function clearSelectedImageFile() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImageFile(null);
    setImagePreview(null);
    setImageError(null);
  }

  function resetForm() {
    clearSelectedImageFile();
    setEditing(null);
    setFormSubjectId(
      subjectFilter !== "all" ? subjectFilter : subjects[0]?.id ?? ""
    );
    setFormDifficulty("medium");
    setFormText("");
    setFormImageUrl("");
    setImageMode("upload");
    setFormOptions(emptyOptions());
    setFormCorrectKey("A");
    setFormExplanation("");
    setFormError(null);
  }

  function openCreate() {
    resetForm();
    setFormOpen(true);
  }

  function openEdit(question: Question) {
    clearSelectedImageFile();
    const existingImageUrl = question.image_url ?? "";
    setEditing(question);
    setFormSubjectId(question.subject_id);
    setFormDifficulty(normalizeDifficulty(question.difficulty));
    setFormText(question.question_text ?? "");
    setFormImageUrl(existingImageUrl);
    setImageMode(
      existingImageUrl && !existingImageUrl.includes(QUESTION_IMAGE_PUBLIC_MARKER)
        ? "link"
        : "upload"
    );
    setFormOptions(normalizeOptions(question.options));
    setFormCorrectKey(normalizeCorrectKey(question.correct_key));
    setFormExplanation(question.explanation ?? "");
    setFormError(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    clearSelectedImageFile();
    setFormOpen(false);
    setFormError(null);
    setEditing(null);
  }

  function updateOptionText(key: OptionKey, value: string) {
    setFormOptions((prev) =>
      prev.map((option) =>
        option.key === key ? { ...option, text: value } : option
      )
    );
  }

  function handleImageFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;

    const validation = validateQuestionImageFile(file);
    if (validation) {
      clearSelectedImageFile();
      setImageError(validation);
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setImageFile(file);
    setImagePreview(objectUrl);
    setImageError(null);
    setFormError(null);
  }

  function handleRemoveImage() {
    if (saving) return;
    clearSelectedImageFile();
    setFormImageUrl("");
    setImageError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const cleanText = formText.trim();
    const cleanExplanation = formExplanation.trim();
    const cleanImageUrl = formImageUrl.trim();

    if (!formSubjectId) {
      setFormError("Pilih mata pelajaran terlebih dahulu.");
      return;
    }
    if (!cleanText) {
      setFormError("Teks soal wajib diisi.");
      return;
    }
    if (imageMode === "link" && cleanImageUrl && !/^https?:\/\//i.test(cleanImageUrl)) {
      setFormError("URL gambar harus diawali http:// atau https://.");
      return;
    }
    if (formOptions.some((option) => !option.text.trim())) {
      setFormError("Semua opsi jawaban A, B, C, dan D wajib diisi.");
      return;
    }
    if (imageMode === "upload" && imageFile) {
      const fileError = validateQuestionImageFile(imageFile);
      if (fileError) {
        setImageError(fileError);
        setFormError(fileError);
        return;
      }
      if (!userId) {
        setFormError(
          "Sesi pengguna tidak ditemukan. Muat ulang halaman lalu coba lagi."
        );
        return;
      }
    }

    setSaving(true);
    let uploadedPath: string | null = null;
    const previousImageUrl = editing?.image_url ?? "";

    try {
      let finalImageUrl = cleanImageUrl || null;

      if (imageMode === "upload" && imageFile) {
        setUploading(true);
        const path = buildQuestionImagePath(userId, imageFile.name);
        const { error: uploadError } = await supabase.storage
          .from(QUESTION_IMAGE_BUCKET)
          .upload(path, imageFile, {
            upsert: false,
            contentType: imageFile.type || "application/octet-stream",
          });

        if (uploadError) {
          setFormError(
            `Gambar gagal diunggah: ${uploadError.message || "terjadi kesalahan pada penyimpanan."}`
          );
          return;
        }

        uploadedPath = path;
        const { data: publicUrlData } = supabase.storage
          .from(QUESTION_IMAGE_BUCKET)
          .getPublicUrl(path);
        const publicUrl = publicUrlData?.publicUrl?.trim() ?? "";
        if (!publicUrl) {
          await removeQuestionImageBestEffort(path);
          uploadedPath = null;
          setFormError(
            "URL gambar tidak dapat dibuat. Coba unggah ulang gambar soal."
          );
          return;
        }
        finalImageUrl = publicUrl;
      }

      const payload = {
        subject_id: formSubjectId,
        question_text: cleanText,
        image_url: finalImageUrl,
        options: formOptions.map((option) => ({
          key: option.key,
          text: option.text.trim(),
        })),
        correct_key: formCorrectKey,
        difficulty: formDifficulty,
        explanation: cleanExplanation || null,
      };

      const result = editing
        ? await supabase.from("questions").update(payload).eq("id", editing.id)
        : await supabase.from("questions").insert(payload);

      if (result.error) {
        if (uploadedPath) {
          await removeQuestionImageBestEffort(uploadedPath);
          uploadedPath = null;
        }
        setFormError(
          `Soal gagal disimpan: ${result.error.message || "terjadi kesalahan pada server."}`
        );
        return;
      }

      const committedUploadPath = uploadedPath;
      uploadedPath = null;

      if (previousImageUrl && previousImageUrl !== finalImageUrl) {
        const oldPath = extractQuestionImagePath(previousImageUrl);
        if (oldPath && oldPath !== committedUploadPath) {
          await removeQuestionImageBestEffort(oldPath);
        }
      }

      clearSelectedImageFile();
      setFormOpen(false);
      setEditing(null);
      notify(
        "success",
        editing
          ? "Soal berhasil diperbarui."
          : "Soal baru berhasil ditambahkan."
      );
      await onChanged();
    } catch {
      if (uploadedPath) {
        await removeQuestionImageBestEffort(uploadedPath);
      }
      setFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setUploading(false);
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const imagePath = deleteTarget.image_url
        ? extractQuestionImagePath(deleteTarget.image_url)
        : null;
      const { error } = await supabase
        .from("questions")
        .delete()
        .eq("id", deleteTarget.id);

      if (error) {
        notify(
          "error",
          `Soal gagal dihapus: ${error.message || "terjadi kesalahan."}`
        );
        return;
      }

      if (imagePath) {
        await removeQuestionImageBestEffort(imagePath);
      }
      notify("success", "Soal berhasil dihapus.");
      setDeleteTarget(null);
      await onChanged();
    } catch {
      notify(
        "error",
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setDeleting(false);
    }
  }

  function handleDownloadTemplate() {
    downloadQuestionImportTemplate();
  }

  async function handleImportFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;

    setImportError(null);
    setImportSuccess(null);
    setImportFileName(file.name);
    setImportRows([]);
    setImportParsing(true);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setImportError("File tidak memiliki sheet data.");
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: false,
      });

      if (rawRows.length === 0) {
        setImportError(
          "File kosong. Tidak ada baris soal yang dapat dibaca."
        );
        return;
      }

      setImportRows(
        rawRows.map((raw, index) => parseImportRow(raw, index, subjects))
      );
    } catch {
      setImportRows([]);
      setImportError(
        "File gagal dibaca. Pastikan format file .xlsx, .xls, atau .csv valid."
      );
    } finally {
      setImportParsing(false);
    }
  }

  function clearImportPreview() {
    if (importing || importParsing) return;
    setImportRows([]);
    setImportFileName("");
    setImportError(null);
  }

  async function handleImportQuestions() {
    if (importing || importParsing) return;
    if (validImportRows.length === 0) {
      setImportError("Tidak ada baris valid yang siap diimpor.");
      return;
    }

    setImporting(true);
    setImportError(null);
    setImportSuccess(null);

    try {
      const payload = validImportRows.map((row) => ({
        subject_id: row.subjectId ?? "",
        question_text: row.questionText,
        image_url: row.imageUrl || null,
        options: row.options.map((option) => ({
          key: option.key,
          text: option.text,
        })),
        correct_key: row.correctKey ?? "A",
        difficulty: row.difficulty ?? "medium",
        explanation: row.explanation || null,
      }));

      const { error } = await supabase.from("questions").insert(payload);
      if (error) {
        setImportError(
          `Import soal gagal: ${error.message || "terjadi kesalahan pada server."}`
        );
        return;
      }

      const importedCount = payload.length;
      setImportSuccess(
        `${importedCount} soal berhasil diimpor ke Bank Soal.`
      );
      setImportRows([]);
      setImportFileName("");
      notify("success", `${importedCount} soal berhasil diimpor.`);
      await onChanged();
    } catch {
      setImportError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
            Bank Soal
          </h2>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Kelola soal try out per mata pelajaran beserta kunci jawabannya.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TactileButton
            variant="neutral"
            size="sm"
            onClick={() => {
              setImportOpen((prev) => !prev);
              setImportError(null);
            }}
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            Import Excel
          </TactileButton>
          <TactileButton size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Soal
          </TactileButton>
        </div>
      </div>

      {importOpen ? (
        <TactileCard className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-[#0F172A]">
                Import Soal Massal
              </h3>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-[#64748B]">
                Unggah file Excel atau CSV dengan kolom mata_pelajaran,
                tingkat_kesulitan, teks_soal, opsi_a sampai opsi_d,
                kunci_jawaban, pembahasan, dan url_gambar. Baris yang valid akan
                diimpor sekaligus ke Bank Soal.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TactileButton
                variant="neutral"
                size="sm"
                onClick={handleDownloadTemplate}
                disabled={importing}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh Template Soal
              </TactileButton>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                disabled={importing}
                aria-label="Tutup panel import Excel"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[2px] active:shadow-none disabled:opacity-60"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-4">
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportFileChange}
              className="sr-only"
              id="question-import-file-input"
            />
            <TactileButton
              variant="neutral"
              size="sm"
              onClick={() => importInputRef.current?.click()}
              loading={importParsing}
              disabled={importing}
            >
              {importParsing ? null : (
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

          {importSuccess ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-800">
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{importSuccess}</span>
            </div>
          ) : null}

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
                    {validImportRows.length} baris valid
                  </span>
                  {invalidImportCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1 font-bold text-red-700 tabular-nums">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      {invalidImportCount} baris bermasalah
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
                    onClick={handleImportQuestions}
                    loading={importing}
                    disabled={validImportRows.length === 0 || importParsing}
                  >
                    {importing ? null : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Import {validImportRows.length} Soal Valid
                  </TactileButton>
                </div>
              </div>

              <div className={`${TABLE_WRAP_CLASS} max-h-80 overflow-y-auto`}>
                <table className="w-full min-w-[760px] border-collapse">
                  <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                    <tr>
                      <th className={`${TH_COMPACT_CLASS} w-14`}>Baris</th>
                      <th className={TH_COMPACT_CLASS}>Mapel</th>
                      <th className={TH_COMPACT_CLASS}>Kesulitan</th>
                      <th className={TH_COMPACT_CLASS}>Teks &amp; Opsi</th>
                      <th className={TH_COMPACT_CLASS}>Kunci</th>
                      <th className={TH_COMPACT_CLASS}>Status Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {importRows.map((row) => (
                      <tr
                        key={row.row}
                        className={
                          row.errors.length > 0 ? "bg-red-50/60" : undefined
                        }
                      >
                        <td
                          className={`${TD_COMPACT_CLASS} text-[#64748B] tabular-nums`}
                        >
                          {row.row}
                        </td>
                        <td className={TD_COMPACT_CLASS}>
                          {row.subjectName || "-"}
                        </td>
                        <td className={TD_COMPACT_CLASS}>
                          {row.difficultyRaw || "Sedang"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="max-w-[260px] truncate font-bold text-[#0F172A]">
                            {row.questionText || "-"}
                          </p>
                          <p className="mt-0.5 max-w-[260px] truncate text-[#64748B]">
                            {row.options
                              .map(
                                (option) =>
                                  `${option.key}. ${option.text || "-"}`
                              )
                              .join(" • ")}
                          </p>
                        </td>
                        <td
                          className={`${TD_COMPACT_CLASS} font-bold tabular-nums`}
                        >
                          {row.correctKeyRaw || "-"}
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
        </TactileCard>
      ) : null}

      {subjects.length === 0 ? (
        <TactileCard className="flex items-start gap-2.5 border-amber-200 bg-amber-50 p-4 shadow-[0_3px_0_0_#FDE68A]">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <p className="text-sm leading-relaxed text-amber-900">
            Data mata pelajaran belum tersedia. Bank soal membutuhkan mata
            pelajaran sebelum dapat diisi.
          </p>
        </TactileCard>
      ) : null}

      {formOpen ? (
        <TactileCard className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-[#0F172A]">
                {editing ? "Edit Soal" : "Tambah Soal"}
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Lengkapi pertanyaan, empat opsi jawaban, dan kunci yang benar.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              aria-label="Tutup form soal"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[2px] active:shadow-none disabled:opacity-60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="question-subject" className={LABEL_CLASS}>
                  Mata Pelajaran
                </label>
                <select
                  id="question-subject"
                  value={formSubjectId}
                  onChange={(event) => setFormSubjectId(event.target.value)}
                  className={SELECT_CLASS}
                  disabled={saving}
                >
                  <option value="">Pilih mata pelajaran</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className={LABEL_CLASS}>Tingkat Kesulitan</span>
                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTY_OPTIONS.map((option) => {
                    const active = formDifficulty === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFormDifficulty(option.value)}
                        disabled={saving}
                        className={`h-10 select-none rounded-xl border px-2 text-xs font-bold transition-all duration-75 active:translate-y-[2px] active:shadow-none disabled:opacity-60 ${
                          active
                            ? "border-[#2563EB] bg-[#2563EB] text-white shadow-[0_2px_0_0_#1E40AF]"
                            : "border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] hover:bg-slate-50"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="question-text" className={LABEL_CLASS}>
                  Teks Soal
                </label>
                <textarea
                  id="question-text"
                  value={formText}
                  onChange={(event) => setFormText(event.target.value)}
                  placeholder="Tulis pertanyaan try out di sini..."
                  rows={3}
                  className={`${INPUT_CLASS} h-auto min-h-[84px] resize-y py-2`}
                  disabled={saving}
                />
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className={LABEL_CLASS}>
                    Gambar Soal{" "}
                    <span className="font-semibold text-[#94A3B8]">
                      (opsional)
                    </span>
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
                    <button
                      type="button"
                      aria-pressed={imageMode === "upload"}
                      onClick={() => {
                        setImageMode("upload");
                        setImageError(null);
                      }}
                      disabled={saving}
                      className={`h-7 rounded-md px-2.5 text-[11px] font-bold transition-all duration-75 disabled:opacity-60 ${
                        imageMode === "upload"
                          ? "bg-white text-[#0F172A] shadow-[0_1px_0_0_#CBD5E1]"
                          : "text-[#64748B] hover:text-[#0F172A]"
                      }`}
                    >
                      Upload Gambar
                    </button>
                    <button
                      type="button"
                      aria-pressed={imageMode === "link"}
                      onClick={() => {
                        setImageMode("link");
                        setImageError(null);
                      }}
                      disabled={saving}
                      className={`h-7 rounded-md px-2.5 text-[11px] font-bold transition-all duration-75 disabled:opacity-60 ${
                        imageMode === "link"
                          ? "bg-white text-[#0F172A] shadow-[0_1px_0_0_#CBD5E1]"
                          : "text-[#64748B] hover:text-[#0F172A]"
                      }`}
                    >
                      Pakai Link Gambar
                    </button>
                  </div>
                </div>

                {imageMode === "upload" ? (
                  <div className="space-y-2">
                    <label
                      htmlFor="question-image-file"
                      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-3.5 text-center transition ${
                        imageFile
                          ? "border-[#2563EB] bg-[#EFF6FF]"
                          : "border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8] hover:bg-slate-50"
                      } ${saving ? "pointer-events-none opacity-60" : ""}`}
                    >
                      <input
                        id="question-image-file"
                        type="file"
                        accept={QUESTION_IMAGE_ACCEPT}
                        onChange={handleImageFileChange}
                        disabled={saving}
                        className="sr-only"
                      />
                      <Upload
                        className="h-4 w-4 text-[#2563EB]"
                        aria-hidden="true"
                      />
                      <span className="mt-1 text-xs font-bold text-[#0F172A]">
                        {imageFile
                          ? "Ganti gambar soal"
                          : "Pilih gambar dari perangkat"}
                      </span>
                      <span className="mt-0.5 text-[11px] text-[#64748B]">
                        JPG, PNG, WEBP, atau GIF • maksimal 5 MB
                      </span>
                      {imageFile ? (
                        <span className="mt-1 max-w-full truncate text-[11px] font-semibold text-[#2563EB] tabular-nums">
                          {imageFile.name} ({formatFileSize(imageFile.size)})
                        </span>
                      ) : null}
                    </label>
                    {imageError ? (
                      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{imageError}</span>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      id="question-image-url"
                      type="url"
                      value={formImageUrl}
                      onChange={(event) => setFormImageUrl(event.target.value)}
                      placeholder="https://..."
                      className={INPUT_CLASS}
                      disabled={saving}
                    />
                    {imageError ? (
                      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{imageError}</span>
                      </div>
                    ) : null}
                  </div>
                )}

                {formImagePreviewSrc ? (
                  <div className="mt-2 flex flex-wrap items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={formImagePreviewSrc}
                      alt="Pratinjau gambar soal"
                      className="max-h-40 w-auto max-w-full rounded-lg border border-[#E2E8F0] bg-white object-contain"
                    />
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      disabled={saving}
                      className="inline-flex h-8 select-none items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-bold text-red-600 shadow-[0_2px_0_0_#FECACA] transition-all duration-75 hover:bg-red-50 active:translate-y-[2px] active:shadow-none disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Hapus Gambar
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            <div>
              <span className={LABEL_CLASS}>Opsi Jawaban</span>
              <div className="grid gap-3 sm:grid-cols-2">
                {formOptions.map((option) => (
                  <div key={option.key}>
                    <label
                      htmlFor={`question-option-${option.key}`}
                      className="mb-1 flex items-center gap-2 text-xs font-bold text-[#475569]"
                    >
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-md border text-[11px] font-extrabold ${
                          formCorrectKey === option.key
                            ? "border-emerald-300 bg-emerald-100 text-emerald-800"
                            : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                        }`}
                      >
                        {option.key}
                      </span>
                      Opsi {option.key}
                    </label>
                    <input
                      id={`question-option-${option.key}`}
                      type="text"
                      value={option.text}
                      onChange={(event) =>
                        updateOptionText(option.key, event.target.value)
                      }
                      placeholder={`Jawaban pilihan ${option.key}`}
                      className={INPUT_CLASS}
                      disabled={saving}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <span className={LABEL_CLASS}>Kunci Jawaban</span>
              <div className="grid grid-cols-4 gap-2 sm:w-80">
                {OPTION_KEYS.map((key) => {
                  const active = formCorrectKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFormCorrectKey(key)}
                      disabled={saving}
                      className={`h-10 select-none rounded-xl border text-sm font-extrabold transition-all duration-75 active:translate-y-[2px] active:shadow-none disabled:opacity-60 ${
                        active
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 shadow-[0_2px_0_0_#A7F3D0]"
                          : "border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] hover:bg-slate-50"
                      }`}
                    >
                      {key}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="question-explanation" className={LABEL_CLASS}>
                Pembahasan{" "}
                <span className="font-semibold text-[#94A3B8]">(opsional)</span>
              </label>
              <textarea
                id="question-explanation"
                value={formExplanation}
                onChange={(event) => setFormExplanation(event.target.value)}
                placeholder="Tuliskan pembahasan atau langkah penyelesaian soal..."
                rows={3}
                className={`${INPUT_CLASS} h-auto min-h-[84px] resize-y py-2`}
                disabled={saving}
              />
            </div>

            {formError ? (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
              <TactileButton
                type="button"
                variant="neutral"
                size="sm"
                onClick={closeForm}
                disabled={saving}
              >
                Batal
              </TactileButton>
              <TactileButton
                type="submit"
                size="sm"
                loading={saving}
                disabled={subjects.length === 0}
              >
                {saving ? null : (
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                )}
                {uploading
                  ? "Mengunggah..."
                  : editing
                    ? "Simpan Perubahan"
                    : "Simpan Soal"}
              </TactileButton>
            </div>
          </form>
        </TactileCard>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_190px_170px]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari teks soal atau opsi..."
            aria-label="Cari soal"
            className={SEARCH_INPUT_CLASS}
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(event) => setSubjectFilter(event.target.value)}
          aria-label="Filter mata pelajaran"
          className={SELECT_CLASS}
        >
          <option value="all">Semua Mapel</option>
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </select>
        <select
          value={difficultyFilter}
          onChange={(event) =>
            setDifficultyFilter(
              event.target.value as "all" | DifficultyValue
            )
          }
          aria-label="Filter tingkat kesulitan"
          className={SELECT_CLASS}
        >
          <option value="all">Semua Kesulitan</option>
          {DIFFICULTY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#64748B]">
          Menampilkan{" "}
          <span className="font-bold text-[#0F172A] tabular-nums">
            {filteredQuestions.length}
          </span>{" "}
          dari{" "}
          <span className="font-bold text-[#0F172A] tabular-nums">
            {questions.length}
          </span>{" "}
          soal
        </p>
      </div>

      {questions.length === 0 ? (
        <TactileCard className="flex flex-col items-center justify-center px-6 py-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-bold text-[#0F172A]">
            Belum ada soal di bank soal
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Klik tombol Tambah Soal untuk membuat soal pertama.
          </p>
        </TactileCard>
      ) : filteredQuestions.length === 0 ? (
        <TactileCard className="flex flex-col items-center justify-center px-6 py-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
            <Search className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-bold text-[#0F172A]">
            Tidak ada soal yang cocok
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Ubah kata kunci, filter mapel, atau tingkat kesulitan.
          </p>
        </TactileCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredQuestions.map((question) => {
            const subject =
              getSubject(question.subjects) ??
              subjects.find((item) => item.id === question.subject_id) ??
              null;
            const accent = subject?.color_accent || "#2563EB";
            const correctKey = normalizeCorrectKey(question.correct_key);
            const options = normalizeOptions(question.options);

            return (
              <TactileCard
                key={question.id}
                className="flex h-full flex-col overflow-hidden"
              >
                <div
                  className="h-1.5 w-full shrink-0 rounded-t-2xl"
                  style={{ backgroundColor: accent }}
                  aria-hidden="true"
                />
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                        style={{ backgroundColor: accent }}
                      >
                        {subject?.name || "Mata Pelajaran"}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${difficultyBadgeClass(
                          question.difficulty
                        )}`}
                      >
                        {translateDifficulty(question.difficulty)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <TactileButton
                        variant="neutral"
                        size="sm"
                        onClick={() => openEdit(question)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </TactileButton>
                      <TactileButton
                        variant="warning"
                        size="sm"
                        onClick={() => setDeleteTarget(question)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Hapus
                      </TactileButton>
                    </div>
                  </div>

                  <p className="mt-2 whitespace-pre-line text-sm font-bold leading-relaxed text-[#0F172A]">
                    {question.question_text}
                  </p>

                  {question.image_url ? (
                    <div className="mt-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={question.image_url}
                        alt={`Gambar soal: ${question.question_text.slice(0, 60)}`}
                        loading="lazy"
                        className="max-h-40 w-auto max-w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] object-contain"
                      />
                    </div>
                  ) : null}

                  <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-2">
                    {options.map((option) => {
                      const isKey = option.key === correctKey;
                      return (
                        <div
                          key={option.key}
                          className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 text-xs leading-relaxed ${
                            isKey
                              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                              : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                          }`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold ${
                              isKey
                                ? "bg-emerald-600 text-white"
                                : "border border-[#E2E8F0] bg-white text-[#475569]"
                            }`}
                          >
                            {option.key}
                          </span>
                          <span className="min-w-0 flex-1 break-words">
                            {option.text || "-"}
                          </span>
                          {isKey ? (
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                              aria-hidden="true"
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {question.explanation?.trim() ? (
                    <div className="mt-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs leading-relaxed text-[#475569]">
                      <p className="font-bold text-[#334155]">Pembahasan</p>
                      <p className="mt-0.5 whitespace-pre-line">
                        {question.explanation}
                      </p>
                    </div>
                  ) : null}
                </div>
              </TactileCard>
            );
          })}
        </div>
      )}

      {deleteTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-question-title"
        >
          <TactileCard className="w-full max-w-md p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 shadow-[0_2px_0_0_#FECACA]">
                <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="delete-question-title"
                  className="text-base font-extrabold tracking-tight text-[#0F172A]"
                >
                  Hapus soal ini?
                </h3>
                <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-[#64748B]">
                  {deleteTarget.question_text}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Tindakan ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <TactileButton
                variant="neutral"
                size="sm"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Batal
              </TactileButton>
              <TactileButton
                variant="warning"
                size="sm"
                onClick={handleDelete}
                loading={deleting}
              >
                {deleting ? null : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Hapus Soal
              </TactileButton>
            </div>
          </TactileCard>
        </div>
      ) : null}
    </div>
  );
}
