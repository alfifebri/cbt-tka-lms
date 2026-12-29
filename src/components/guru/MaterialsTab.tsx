"use client";

import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  AlertCircle,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import { supabase } from "@/lib/supabase";
import type { LmsMaterial, Subject } from "@/types/database";
import {
  FILE_TYPE_OPTIONS,
  INPUT_CLASS,
  LABEL_CLASS,
  SELECT_CLASS,
  formatDateTime,
  getSubject,
  type NotifyAdmin,
} from "./guru-utils";

interface MaterialsTabProps {
  materials: LmsMaterial[];
  subjects: Subject[];
  userId: string;
  onChanged: () => Promise<void> | void;
  notify: NotifyAdmin;
}

const DOC_ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx";
const DOC_EXTENSIONS = ["pdf", "doc", "docx", "ppt", "pptx"];
const VIDEO_ACCEPT = ".mp4,.webm";
const VIDEO_EXTENSIONS = ["mp4", "webm"];
const STORAGE_BUCKET = "lms-materials";
const STORAGE_PUBLIC_MARKER = `/storage/v1/object/public/${STORAGE_BUCKET}/`;

function normalizeFileType(value: string | null | undefined): string {
  const key = (value ?? "").trim().toLowerCase();
  return (
    FILE_TYPE_OPTIONS.find((option) => option.toLowerCase() === key) ?? "PDF"
  );
}

function defaultSourceMode(fileType: string): "upload" | "link" {
  if (fileType === "PDF" || fileType === "Modul") return "upload";
  return "link";
}

function isStorageUrl(url: string): boolean {
  return url.includes(STORAGE_PUBLIC_MARKER);
}

function isYoutubeUrl(url: string): boolean {
  return /^https?:\/\/((www\.|m\.)?youtube\.com|youtu\.be)\//i.test(url);
}

function sanitizeFileName(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "materi";
}

function extractStoragePath(url: string): string | null {
  const index = url.indexOf(STORAGE_PUBLIC_MARKER);
  if (index === -1) return null;
  const raw = url.slice(index + STORAGE_PUBLIC_MARKER.length).split("?")[0];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function uploadRule(fileType: string): {
  accept: string;
  extensions: string[];
  maxBytes: number;
  maxLabel: string;
  label: string;
} {
  if (fileType === "Video") {
    return {
      accept: VIDEO_ACCEPT,
      extensions: VIDEO_EXTENSIONS,
      maxBytes: 20 * 1024 * 1024,
      maxLabel: "20 MB",
      label: "video",
    };
  }
  return {
    accept: DOC_ACCEPT,
    extensions: DOC_EXTENSIONS,
    maxBytes: 10 * 1024 * 1024,
    maxLabel: "10 MB",
    label: "dokumen",
  };
}

async function removeStorageFileBestEffort(path: string): Promise<void> {
  try {
    await supabase.storage.from(STORAGE_BUCKET).remove([path]);
  } catch {
    return;
  }
}

interface FileDropzoneProps {
  id: string;
  accept: string;
  hint: string;
  file: File | null;
  disabled?: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

function FileDropzone({
  id,
  accept,
  hint,
  file,
  disabled = false,
  onChange,
}: FileDropzoneProps) {
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition ${
        file
          ? "border-[#2563EB] bg-[#EFF6FF]"
          : "border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8] hover:bg-slate-50"
      } ${disabled ? "pointer-events-none opacity-60" : ""}`}
    >
      <input
        id={id}
        type="file"
        accept={accept}
        onChange={onChange}
        disabled={disabled}
        className="sr-only"
      />
      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#2563EB] shadow-[0_2px_0_0_#E2E8F0]">
        <Upload className="h-4 w-4" aria-hidden="true" />
      </span>
      {file ? (
        <>
          <span className="mt-2 max-w-full break-all text-xs font-bold text-[#0F172A]">
            {file.name}
          </span>
          <span className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
            {formatFileSize(file.size)} • Klik untuk mengganti file
          </span>
        </>
      ) : (
        <>
          <span className="mt-2 text-xs font-bold text-[#0F172A]">
            Klik untuk memilih file
          </span>
          <span className="mt-0.5 text-[11px] text-[#64748B]">{hint}</span>
        </>
      )}
    </label>
  );
}

export default function MaterialsTab({
  materials,
  subjects,
  userId,
  onChanged,
  notify,
}: MaterialsTabProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LmsMaterial | null>(null);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [fileType, setFileType] = useState("PDF");
  const [sourceMode, setSourceMode] = useState<"upload" | "link">("upload");
  const [fileUrl, setFileUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LmsMaterial | null>(null);
  const [deleting, setDeleting] = useState(false);

  function resetForm() {
    setEditing(null);
    setTitle("");
    setSubjectId(subjects[0]?.id ?? "");
    setFileType("PDF");
    setSourceMode("upload");
    setFileUrl("");
    setSelectedFile(null);
    setFileError(null);
    setDescription("");
    setFormError(null);
  }

  function openCreate() {
    resetForm();
    setFormOpen(true);
  }

  function openEdit(material: LmsMaterial) {
    const nextType = normalizeFileType(material.file_type);
    const url = material.file_url ?? "";
    setEditing(material);
    setTitle(material.title ?? "");
    setSubjectId(material.subject_id);
    setFileType(nextType);
    setFileUrl(url);
    setDescription(material.description ?? "");
    setSelectedFile(null);
    setFileError(null);
    setFormError(null);
    if (nextType === "Video") {
      setSourceMode(isStorageUrl(url) ? "upload" : "link");
    } else if (nextType === "Link") {
      setSourceMode("link");
    } else {
      setSourceMode(url && !isStorageUrl(url) ? "link" : "upload");
    }
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setFormError(null);
    setFileError(null);
    setEditing(null);
  }

  function handleFileTypeChange(nextType: string) {
    setFileType(nextType);
    setSourceMode(defaultSourceMode(nextType));
    setSelectedFile(null);
    setFileError(null);
    setFormError(null);
    setFileUrl("");
  }

  function handleSelectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;

    const rule = uploadRule(fileType);
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!rule.extensions.includes(extension)) {
      setSelectedFile(null);
      setFileError(
        fileType === "Video"
          ? "Format video tidak didukung. Gunakan file MP4 atau WEBM."
          : "Format file tidak didukung. Gunakan PDF, DOC, DOCX, PPT, atau PPTX."
      );
      return;
    }
    if (file.size > rule.maxBytes) {
      setSelectedFile(null);
      setFileError(
        `Ukuran file melebihi batas maksimal ${rule.maxLabel}. Pilih file ${rule.label} yang lebih kecil.`
      );
      return;
    }

    setSelectedFile(file);
    setFileError(null);
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();

    if (!cleanTitle) {
      setFormError("Judul materi wajib diisi.");
      return;
    }
    if (!subjectId) {
      setFormError("Pilih mata pelajaran terlebih dahulu.");
      return;
    }

    const isUploadMode =
      (fileType === "PDF" || fileType === "Modul" || fileType === "Video") &&
      sourceMode === "upload";

    if (isUploadMode && !selectedFile && !(editing && editing.file_url)) {
      setFormError(
        `Pilih file ${uploadRule(fileType).label} yang akan diunggah terlebih dahulu.`
      );
      return;
    }
    if (!isUploadMode) {
      const cleanUrl = fileUrl.trim();
      if (!cleanUrl) {
        setFormError(
          fileType === "Video"
            ? "Link YouTube wajib diisi."
            : "URL materi wajib diisi."
        );
        return;
      }
      if (!/^https?:\/\//i.test(cleanUrl)) {
        setFormError("URL materi harus diawali http:// atau https://.");
        return;
      }
      if (fileType === "Video" && !isYoutubeUrl(cleanUrl)) {
        setFormError(
          "Link video harus berupa URL YouTube (youtube.com atau youtu.be)."
        );
        return;
      }
    }

    setSaving(true);
    let uploadedPath: string | null = null;
    try {
      let finalFileUrl = "";

      if (isUploadMode) {
        if (selectedFile) {
          const safeName = sanitizeFileName(selectedFile.name);
          const path = `${userId}/${Date.now()}-${safeName}`;
          setUploading(true);
          const { error: uploadError } = await supabase.storage
            .from(STORAGE_BUCKET)
            .upload(path, selectedFile, { upsert: false });
          setUploading(false);

          if (uploadError) {
            setFormError(
              `Upload file gagal: ${uploadError.message || "pastikan bucket lms-materials tersedia dan coba lagi."}`
            );
            return;
          }

          uploadedPath = path;
          const { data: publicData } = supabase.storage
            .from(STORAGE_BUCKET)
            .getPublicUrl(path);
          finalFileUrl = publicData?.publicUrl ?? "";
          if (!finalFileUrl) {
            await removeStorageFileBestEffort(path);
            uploadedPath = null;
            setFormError(
              "URL publik file gagal dibuat. Coba unggah ulang atau gunakan opsi link."
            );
            return;
          }
        } else if (editing?.file_url) {
          finalFileUrl = editing.file_url;
        }
      } else {
        finalFileUrl = fileUrl.trim();
      }

      const payload = {
        title: cleanTitle,
        subject_id: subjectId,
        file_type: fileType,
        file_url: finalFileUrl,
        description: cleanDescription || null,
        uploaded_by: userId,
      };

      const result = editing
        ? await supabase
            .from("lms_materials")
            .update(payload)
            .eq("id", editing.id)
        : await supabase.from("lms_materials").insert(payload);

      if (result.error) {
        if (uploadedPath) {
          await removeStorageFileBestEffort(uploadedPath);
        }
        setFormError(
          `Materi gagal disimpan: ${result.error.message || "terjadi kesalahan pada server."}`
        );
        return;
      }

      setFormOpen(false);
      setEditing(null);
      setSelectedFile(null);
      setFileError(null);
      notify(
        "success",
        editing
          ? "Materi belajar berhasil diperbarui."
          : "Materi belajar baru berhasil ditambahkan."
      );
      await onChanged();
    } catch {
      if (uploadedPath) {
        await removeStorageFileBestEffort(uploadedPath);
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
      const { error } = await supabase
        .from("lms_materials")
        .delete()
        .eq("id", deleteTarget.id);

      if (error) {
        notify(
          "error",
          `Materi gagal dihapus: ${error.message || "terjadi kesalahan."}`
        );
        return;
      }

      const storagePath = deleteTarget.file_url
        ? extractStoragePath(deleteTarget.file_url)
        : null;
      if (storagePath) {
        await removeStorageFileBestEffort(storagePath);
      }

      notify("success", "Materi belajar berhasil dihapus.");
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

  const isDocumentType = fileType === "PDF" || fileType === "Modul";
  const isVideoType = fileType === "Video";
  const isLinkType = fileType === "Link";
  const uploadMode =
    isDocumentType || isVideoType ? sourceMode === "upload" : false;
  const rule = uploadRule(fileType);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
            Materi LMS
          </h2>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Bagikan bahan belajar berupa unggahan file atau tautan untuk siswa.
          </p>
        </div>
        <TactileButton size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Materi
        </TactileButton>
      </div>

      {formOpen ? (
        <TactileCard className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-[#0F172A]">
                {editing ? "Edit Materi" : "Tambah Materi"}
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Materi akan langsung tampil di Portal Siswa sesuai mata
                pelajaran.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              aria-label="Tutup form materi"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[2px] active:shadow-none disabled:opacity-60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="material-title" className={LABEL_CLASS}>
                  Judul
                </label>
                <input
                  id="material-title"
                  type="text"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Contoh: Rangkuman Operasi Hitung Pecahan"
                  className={INPUT_CLASS}
                  disabled={saving}
                />
              </div>

              <div>
                <label htmlFor="material-subject" className={LABEL_CLASS}>
                  Mata Pelajaran
                </label>
                <select
                  id="material-subject"
                  value={subjectId}
                  onChange={(event) => setSubjectId(event.target.value)}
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
                <label htmlFor="material-type" className={LABEL_CLASS}>
                  Tipe File
                </label>
                <select
                  id="material-type"
                  value={fileType}
                  onChange={(event) =>
                    handleFileTypeChange(event.target.value)
                  }
                  className={SELECT_CLASS}
                  disabled={saving}
                >
                  {FILE_TYPE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={LABEL_CLASS}>
                    {isLinkType ? "URL Materi" : "Sumber Materi"}
                  </span>
                  {isDocumentType || isVideoType ? (
                    <div className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1">
                      {isDocumentType ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSourceMode("upload");
                              setFileError(null);
                            }}
                            disabled={saving}
                            aria-pressed={sourceMode === "upload"}
                            className={`inline-flex h-8 select-none items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-all duration-75 active:translate-y-[2px] active:shadow-none disabled:opacity-60 ${
                              sourceMode === "upload"
                                ? "border-[#E2E8F0] bg-white text-[#1D4ED8] shadow-[0_2px_0_0_#BFDBFE]"
                                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                            }`}
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            Upload dari Perangkat
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSourceMode("link");
                              setFileError(null);
                            }}
                            disabled={saving}
                            aria-pressed={sourceMode === "link"}
                            className={`inline-flex h-8 select-none items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-all duration-75 active:translate-y-[2px] active:shadow-none disabled:opacity-60 ${
                              sourceMode === "link"
                                ? "border-[#E2E8F0] bg-white text-[#1D4ED8] shadow-[0_2px_0_0_#BFDBFE]"
                                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                            }`}
                          >
                            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Pakai Link (Google Drive)
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSourceMode("link");
                              setFileError(null);
                            }}
                            disabled={saving}
                            aria-pressed={sourceMode === "link"}
                            className={`inline-flex h-8 select-none items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-all duration-75 active:translate-y-[2px] active:shadow-none disabled:opacity-60 ${
                              sourceMode === "link"
                                ? "border-[#E2E8F0] bg-white text-[#1D4ED8] shadow-[0_2px_0_0_#BFDBFE]"
                                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                            }`}
                          >
                            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Link YouTube
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSourceMode("upload");
                              setFileError(null);
                            }}
                            disabled={saving}
                            aria-pressed={sourceMode === "upload"}
                            className={`inline-flex h-8 select-none items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-all duration-75 active:translate-y-[2px] active:shadow-none disabled:opacity-60 ${
                              sourceMode === "upload"
                                ? "border-[#E2E8F0] bg-white text-[#1D4ED8] shadow-[0_2px_0_0_#BFDBFE]"
                                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                            }`}
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            Upload Video
                          </button>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>

                {uploadMode ? (
                  <div className="space-y-2">
                    <FileDropzone
                      id="material-file"
                      accept={rule.accept}
                      hint={
                        isVideoType
                          ? "MP4 atau WEBM, maksimal 20 MB"
                          : "PDF, DOC, DOCX, PPT, atau PPTX, maksimal 10 MB"
                      }
                      file={selectedFile}
                      disabled={saving}
                      onChange={handleSelectFile}
                    />
                    {fileError ? (
                      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">
                        <AlertCircle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{fileError}</span>
                      </div>
                    ) : null}
                    {editing?.file_url ? (
                      <p className="text-[11px] text-[#64748B]">
                        File saat ini:{" "}
                        <a
                          href={editing.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-[#2563EB] hover:underline"
                        >
                          buka file saat ini
                        </a>
                        . Biarkan kosong jika tidak mengganti file.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label htmlFor="material-url" className={LABEL_CLASS}>
                      {isVideoType
                        ? "Link YouTube"
                        : isDocumentType
                          ? "Link Materi (Google Drive)"
                          : "URL Materi"}
                    </label>
                    <input
                      id="material-url"
                      type="url"
                      value={fileUrl}
                      onChange={(event) => setFileUrl(event.target.value)}
                      placeholder={
                        isVideoType
                          ? "https://youtube.com/... atau https://youtu.be/..."
                          : isDocumentType
                            ? "https://drive.google.com/..."
                            : "https://..."
                      }
                      className={INPUT_CLASS}
                      disabled={saving}
                    />
                    {editing?.file_url ? (
                      <p className="text-[11px] text-[#64748B]">
                        File saat ini:{" "}
                        <a
                          href={editing.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-[#2563EB] hover:underline"
                        >
                          buka file saat ini
                        </a>
                        .
                      </p>
                    ) : null}
                  </div>
                )}

                {isVideoType ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                    Untuk video durasi panjang, disarankan upload ke YouTube
                    (Unlisted) lalu tempel link-nya agar lebih ringan dan hemat
                    kuota.
                  </p>
                ) : null}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="material-description" className={LABEL_CLASS}>
                  Deskripsi Singkat
                </label>
                <textarea
                  id="material-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Ringkasan isi materi (opsional)"
                  rows={2}
                  className={`${INPUT_CLASS} h-auto min-h-[68px] resize-y py-2`}
                  disabled={saving}
                />
              </div>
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
                  <FileText className="h-4 w-4" aria-hidden="true" />
                )}
                {uploading
                  ? "Mengunggah..."
                  : editing
                    ? "Simpan Perubahan"
                    : "Simpan Materi"}
              </TactileButton>
            </div>
          </form>
        </TactileCard>
      ) : null}

      {materials.length === 0 ? (
        <TactileCard className="flex flex-col items-center justify-center px-6 py-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
            <FolderOpen className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-bold text-[#0F172A]">
            Belum ada materi belajar
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Klik tombol Tambah Materi untuk membagikan bahan belajar pertama.
          </p>
        </TactileCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {materials.map((material) => {
            const subject =
              getSubject(material.subjects) ??
              subjects.find((item) => item.id === material.subject_id) ??
              null;

            return (
              <TactileCard
                key={material.id}
                className="flex h-full flex-col p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                        style={{
                          backgroundColor:
                            subject?.color_accent || "#2563EB",
                        }}
                      >
                        {subject?.name || "Mata Pelajaran"}
                      </span>
                      <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold uppercase text-[#475569]">
                        {material.file_type || "Materi"}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-extrabold leading-snug tracking-tight text-[#0F172A]">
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

                <p className="mt-3 text-[11px] text-[#64748B] tabular-nums">
                  Ditambahkan {formatDateTime(material.created_at)}
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
                  {material.file_url ? (
                    <a
                      href={material.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 select-none items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-xs font-semibold text-[#2563EB] shadow-[0_4px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[4px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                    >
                      Buka Tautan
                      <ExternalLink
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </a>
                  ) : null}
                  <div className="ml-auto flex items-center gap-2">
                    <TactileButton
                      variant="neutral"
                      size="sm"
                      onClick={() => openEdit(material)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </TactileButton>
                    <TactileButton
                      variant="warning"
                      size="sm"
                      onClick={() => setDeleteTarget(material)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Hapus
                    </TactileButton>
                  </div>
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
          aria-labelledby="delete-material-title"
        >
          <TactileCard className="w-full max-w-md p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 shadow-[0_2px_0_0_#FECACA]">
                <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="delete-material-title"
                  className="text-base font-extrabold tracking-tight text-[#0F172A]"
                >
                  Hapus materi ini?
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#64748B]">
                  Materi{" "}
                  <span className="font-bold text-[#0F172A]">
                    {deleteTarget.title}
                  </span>{" "}
                  akan dihapus permanen dan tidak tampil lagi di Portal Siswa.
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
                Hapus Materi
              </TactileButton>
            </div>
          </TactileCard>
        </div>
      ) : null}
    </div>
  );
}
