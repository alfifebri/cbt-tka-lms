"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  AlertCircle,
  CalendarDays,
  Clock,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Trash2,
  X,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import { supabase } from "@/lib/supabase";
import type { ExamSession, Subject } from "@/types/database";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  SELECT_CLASS,
  formatDateTimeParts,
  getSubject,
  localInputToIso,
  toDatetimeLocalValue,
  type NotifyAdmin,
} from "./admin-utils";

interface SessionsTabProps {
  sessions: ExamSession[];
  subjects: Subject[];
  onChanged: () => Promise<void> | void;
  notify: NotifyAdmin;
}

export default function SessionsTab({
  sessions,
  subjects,
  onChanged,
  notify,
}: SessionsTabProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExamSession | null>(null);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sessionNumber, setSessionNumber] = useState(1);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("90");
  const [isActive, setIsActive] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamSession | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sortedSessions = [...sessions].sort((first, second) => {
    if (first.session_number !== second.session_number) {
      return first.session_number - second.session_number;
    }
    return (
      new Date(first.start_time).getTime() -
      new Date(second.start_time).getTime()
    );
  });

  function resetForm() {
    setTitle("");
    setSubjectId(subjects[0]?.id ?? "");
    setSessionNumber(1);
    setStartTime("");
    setEndTime("");
    setDurationMinutes("90");
    setIsActive(false);
    setFormError(null);
    setEditing(null);
  }

  function openCreate() {
    resetForm();
    setFormOpen(true);
  }

  function openEdit(session: ExamSession) {
    setEditing(session);
    setTitle(session.title || "");
    setSubjectId(session.subject_id);
    setSessionNumber(session.session_number === 2 ? 2 : 1);
    setStartTime(toDatetimeLocalValue(session.start_time));
    setEndTime(toDatetimeLocalValue(session.end_time));
    setDurationMinutes(String(session.duration_minutes));
    setIsActive(Boolean(session.is_active));
    setFormError(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setFormError(null);
    setEditing(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError("Judul sesi wajib diisi.");
      return;
    }
    if (!subjectId) {
      setFormError("Pilih mata pelajaran terlebih dahulu.");
      return;
    }
    if (sessionNumber !== 1 && sessionNumber !== 2) {
      setFormError("Nomor sesi harus 1 atau 2.");
      return;
    }
    const startIso = localInputToIso(startTime);
    const endIso = localInputToIso(endTime);
    if (!startIso || !endIso) {
      setFormError("Waktu mulai dan waktu selesai wajib diisi.");
      return;
    }
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setFormError("Waktu selesai harus setelah waktu mulai.");
      return;
    }
    const duration = Number(durationMinutes);
    if (!Number.isFinite(duration) || duration <= 0) {
      setFormError("Durasi harus berupa angka lebih dari 0 menit.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        subject_id: subjectId,
        session_number: sessionNumber,
        start_time: startIso,
        end_time: endIso,
        duration_minutes: Math.round(duration),
        is_active: isActive,
      };

      const result = editing
        ? await supabase
            .from("exam_sessions")
            .update(payload)
            .eq("id", editing.id)
        : await supabase.from("exam_sessions").insert(payload);

      if (result.error) {
        setFormError(
          `Sesi gagal disimpan: ${result.error.message || "terjadi kesalahan pada server."}`
        );
        return;
      }

      setFormOpen(false);
      setEditing(null);
      notify(
        "success",
        editing
          ? "Sesi try out berhasil diperbarui."
          : "Sesi try out baru berhasil dibuat."
      );
      await onChanged();
    } catch {
      setFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(session: ExamSession) {
    if (busyId) return;
    setBusyId(session.id);
    try {
      const nextValue = !session.is_active;
      const { error } = await supabase
        .from("exam_sessions")
        .update({ is_active: nextValue })
        .eq("id", session.id);

      if (error) {
        notify(
          "error",
          `Status sesi gagal diubah: ${error.message || "terjadi kesalahan."}`
        );
        return;
      }

      notify(
        "success",
        nextValue
          ? "Sesi try out diaktifkan dan siap dikerjakan siswa."
          : "Sesi try out dinonaktifkan."
      );
      await onChanged();
    } catch {
      notify(
        "error",
        "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const { error } = await supabase
        .from("exam_sessions")
        .delete()
        .eq("id", deleteTarget.id);

      if (error) {
        notify(
          "error",
          "Sesi gagal dihapus. Pastikan tidak ada data pengerjaan siswa yang masih terhubung dengan sesi ini."
        );
        return;
      }

      notify("success", "Sesi try out berhasil dihapus.");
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
            Sesi &amp; Kloter
          </h2>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Atur jadwal, mata pelajaran, durasi, dan status aktif sesi try out.
          </p>
        </div>
        <TactileButton size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Sesi
        </TactileButton>
      </div>

      {subjects.length === 0 ? (
        <TactileCard className="flex items-start gap-2.5 border-amber-200 bg-amber-50 p-4 shadow-[0_3px_0_0_#FDE68A]">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <p className="text-sm leading-relaxed text-amber-900">
            Data mata pelajaran belum tersedia. Sesi try out membutuhkan mata
            pelajaran sebelum dapat dibuat.
          </p>
        </TactileCard>
      ) : null}

      {formOpen ? (
        <TactileCard className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-[#0F172A]">
                {editing ? "Edit Sesi Try Out" : "Tambah Sesi Try Out"}
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Lengkapi jadwal dan identitas sesi. Toggle aktif menentukan
                apakah sesi tampil di dashboard siswa.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              aria-label="Tutup form sesi"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[2px] active:shadow-none disabled:opacity-60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="session-title" className={LABEL_CLASS}>
                  Judul Sesi
                </label>
                <input
                  id="session-title"
                  type="text"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Contoh: Try Out TKA SD Gelombang 1"
                  className={INPUT_CLASS}
                  disabled={saving}
                />
              </div>

              <div>
                <label htmlFor="session-subject" className={LABEL_CLASS}>
                  Mata Pelajaran
                </label>
                <select
                  id="session-subject"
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
                <label htmlFor="session-number" className={LABEL_CLASS}>
                  Kloter Sesi
                </label>
                <select
                  id="session-number"
                  value={sessionNumber}
                  onChange={(event) =>
                    setSessionNumber(Number(event.target.value) === 2 ? 2 : 1)
                  }
                  className={SELECT_CLASS}
                  disabled={saving}
                >
                  <option value={1}>Sesi 1</option>
                  <option value={2}>Sesi 2</option>
                </select>
              </div>

              <div>
                <label htmlFor="session-start" className={LABEL_CLASS}>
                  Waktu Mulai
                </label>
                <input
                  id="session-start"
                  type="datetime-local"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  className={INPUT_CLASS}
                  disabled={saving}
                />
              </div>

              <div>
                <label htmlFor="session-end" className={LABEL_CLASS}>
                  Waktu Selesai
                </label>
                <input
                  id="session-end"
                  type="datetime-local"
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                  className={INPUT_CLASS}
                  disabled={saving}
                />
              </div>

              <div>
                <label htmlFor="session-duration" className={LABEL_CLASS}>
                  Durasi (menit)
                </label>
                <input
                  id="session-duration"
                  type="number"
                  min={1}
                  step={1}
                  value={durationMinutes}
                  onChange={(event) => setDurationMinutes(event.target.value)}
                  className={INPUT_CLASS}
                  disabled={saving}
                />
              </div>

              <div>
                <span className={LABEL_CLASS}>Status Sesi</span>
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setIsActive((value) => !value)}
                  disabled={saving}
                  className={`inline-flex h-10 w-full items-center justify-between gap-2 rounded-xl border px-3 text-sm font-bold shadow-[0_2px_0_0_#E2E8F0] transition-all duration-75 active:translate-y-[2px] active:shadow-none disabled:opacity-60 ${
                    isActive
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-[#E2E8F0] bg-white text-[#475569]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        isActive ? "bg-emerald-500" : "bg-slate-300"
                      }`}
                      aria-hidden="true"
                    />
                    {isActive ? "Aktif" : "Nonaktif"}
                  </span>
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    Klik untuk ubah
                  </span>
                </button>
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
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                )}
                {editing ? "Simpan Perubahan" : "Simpan Sesi"}
              </TactileButton>
            </div>
          </form>
        </TactileCard>
      ) : null}

      {sortedSessions.length === 0 && !formOpen ? (
        <TactileCard className="flex flex-col items-center justify-center px-6 py-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_2px_0_0_#E2E8F0]">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-bold text-[#0F172A]">
            Belum ada sesi try out
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Klik tombol Tambah Sesi untuk menyusun jadwal try out pertama.
          </p>
        </TactileCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {sortedSessions.map((session) => {
            const subject = getSubject(session.subjects);
            const accent = subject?.color_accent || "#2563EB";
            const isBusy = busyId === session.id;

            return (
              <TactileCard
                key={session.id}
                className="flex h-full flex-col overflow-hidden"
              >
                <div
                  className="h-1.5 w-full shrink-0 rounded-t-2xl"
                  style={{ backgroundColor: accent }}
                  aria-hidden="true"
                />
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold text-[#475569] tabular-nums">
                          Sesi {session.session_number}
                        </span>
                        <span
                          className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                          style={{ backgroundColor: accent }}
                        >
                          {subject?.name || "Mata Pelajaran"}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold leading-snug tracking-tight text-[#0F172A]">
                        {session.title ||
                          `Try Out TKA SD Sesi ${session.session_number}`}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                        session.is_active
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          session.is_active ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                        aria-hidden="true"
                      />
                      {session.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-xs text-[#475569]">
                    <p className="flex items-start gap-2">
                      <CalendarDays
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]"
                        aria-hidden="true"
                      />
                      <span className="tabular-nums">
                        {formatDateTimeParts(
                          session.start_time,
                          session.end_time
                        )}
                      </span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Clock
                        className="h-3.5 w-3.5 shrink-0 text-[#D97706]"
                        aria-hidden="true"
                      />
                      <span className="tabular-nums">
                        {session.duration_minutes} menit pengerjaan
                      </span>
                    </p>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-4">
                    <TactileButton
                      variant={session.is_active ? "neutral" : "success"}
                      size="sm"
                      onClick={() => handleToggle(session)}
                      loading={isBusy}
                      disabled={Boolean(busyId) && !isBusy}
                    >
                      {isBusy ? null : session.is_active ? (
                        <PowerOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {session.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </TactileButton>
                    <TactileButton
                      variant="neutral"
                      size="sm"
                      onClick={() => openEdit(session)}
                      disabled={Boolean(busyId)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </TactileButton>
                    <TactileButton
                      variant="warning"
                      size="sm"
                      onClick={() => setDeleteTarget(session)}
                      disabled={Boolean(busyId)}
                      className="ml-auto"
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
          aria-labelledby="delete-session-title"
        >
          <TactileCard className="w-full max-w-md p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 shadow-[0_2px_0_0_#FECACA]">
                <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="delete-session-title"
                  className="text-base font-extrabold tracking-tight text-[#0F172A]"
                >
                  Hapus sesi ini?
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#64748B]">
                  Sesi{" "}
                  <span className="font-bold text-[#0F172A]">
                    {deleteTarget.title ||
                      `Try Out TKA SD Sesi ${deleteTarget.session_number}`}
                  </span>{" "}
                  akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.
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
                Hapus Sesi
              </TactileButton>
            </div>
          </TactileCard>
        </div>
      ) : null}
    </div>
  );
}
