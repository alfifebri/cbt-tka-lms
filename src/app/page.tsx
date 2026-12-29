"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  Save,
  ShieldCheck,
  Users,
} from "lucide-react";
import TactileButton from "@/components/ui/TactileButton";
import TactileCard from "@/components/ui/TactileCard";
import { supabase } from "@/lib/supabase";
import type { Profile, UserRole } from "@/types/database";

type RoleIcon = typeof GraduationCap;

const ROLE_ORDER: UserRole[] = ["siswa", "guru", "sekolah", "admin"];

const ROLE_META: Record<
  UserRole,
  {
    label: string;
    icon: RoleIcon;
    fieldLabel: string;
    placeholder: string;
    helper: string;
  }
> = {
  siswa: {
    label: "Siswa",
    icon: GraduationCap,
    fieldLabel: "NISN atau Email",
    placeholder: "0012345678 atau nama@email.com",
    helper: "Ketik NISN berupa angka saja, atau email akun siswa.",
  },
  guru: {
    label: "Guru",
    icon: BookOpen,
    fieldLabel: "Email",
    placeholder: "nama@sekolah.sch.id",
    helper: "Gunakan email akun guru yang terdaftar di sekolah.",
  },
  sekolah: {
    label: "Sekolah",
    icon: Building2,
    fieldLabel: "Email",
    placeholder: "sekolah@sch.id",
    helper: "Gunakan email resmi akun sekolah.",
  },
  admin: {
    label: "Admin",
    icon: ShieldCheck,
    fieldLabel: "Email",
    placeholder: "admin@tka.local",
    helper: "Gunakan email akun admin portal.",
  },
};

const ROLE_LABEL: Record<UserRole, string> = {
  siswa: "Siswa",
  guru: "Guru",
  sekolah: "Sekolah",
  admin: "Admin",
};

const QUIZ_OPTIONS = [
  { key: "A", text: "2.000" },
  { key: "B", text: "3.000" },
  { key: "C", text: "3.100" },
  { key: "D", text: "3.250" },
];

const CORRECT_OPTION = "B";

const FEATURES = [
  {
    icon: Users,
    title: "Multi-Role",
    description: "Siswa, guru, sekolah, dan admin dalam satu portal.",
  },
  {
    icon: Save,
    title: "Auto-Save Jawaban",
    description: "Jawaban tersimpan otomatis selama try out berlangsung.",
  },
  {
    icon: BarChart3,
    title: "Rekap & LMS",
    description: "Rekap nilai, peringkat, dan materi belajar dalam satu tempat.",
  },
];

const INPUT_CLASS =
  "h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 text-sm text-[#0F172A] outline-none transition-colors placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/15 disabled:cursor-not-allowed disabled:opacity-60";

function mapAuthError(message: string): string {
  const normalized = message.toLowerCase();

  if (normalized.includes("invalid login credentials")) {
    return "NISN/email atau kata sandi salah. Periksa kembali lalu coba lagi.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Email belum dikonfirmasi. Cek kotak masuk email atau hubungi admin sekolah.";
  }
  if (
    normalized.includes("rate limit") ||
    normalized.includes("too many requests")
  ) {
    return "Terlalu banyak percobaan masuk. Tunggu beberapa saat lalu coba lagi.";
  }
  if (
    normalized.includes("failed to fetch") ||
    normalized.includes("network")
  ) {
    return "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
  }
  if (normalized.includes("invalid email")) {
    return "Format email tidak valid. Periksa kembali alamat email Anda.";
  }
  return "Login gagal. Periksa data akun Anda lalu coba lagi.";
}

export default function HomePage() {
  const router = useRouter();

  const [selectedOption, setSelectedOption] = useState<string | null>(null);

  const [role, setRole] = useState<UserRole>("siswa");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const meta = ROLE_META[role];
  const isSiswa = role === "siswa";

  function handleRoleChange(nextRole: UserRole) {
    if (loading || nextRole === role) return;
    setRole(nextRole);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setError(null);

    const trimmedIdentifier = identifier.trim();
    if (!trimmedIdentifier) {
      setError(
        isSiswa
          ? "NISN atau email wajib diisi."
          : "Email wajib diisi."
      );
      return;
    }
    if (!password) {
      setError("Kata sandi wajib diisi.");
      return;
    }

    let loginEmail: string;

    if (isSiswa) {
      if (/^\d+$/.test(trimmedIdentifier)) {
        loginEmail = `${trimmedIdentifier}@siswa.tka.local`;
      } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedIdentifier)) {
        loginEmail = trimmedIdentifier.toLowerCase();
      } else {
        setError(
          "Masukkan NISN berupa angka saja atau alamat email yang valid."
        );
        return;
      }
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedIdentifier)) {
        setError("Masukkan alamat email yang valid.");
        return;
      }
      loginEmail = trimmedIdentifier.toLowerCase();
    }

    setLoading(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email: loginEmail,
          password,
        });

      if (authError) {
        setError(mapAuthError(authError.message));
        return;
      }

      if (!authData.user) {
        setError("Login tidak menghasilkan sesi. Silakan coba lagi.");
        return;
      }

      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, role, school_id, nisn, class_name")
        .eq("id", authData.user.id)
        .maybeSingle();

      if (profileError) {
        await supabase.auth.signOut();
        setError(
          "Profil akun gagal dibaca. Hubungi admin sekolah untuk memeriksa data akun."
        );
        return;
      }

      const profile = profileData as Profile | null;

      if (!profile) {
        await supabase.auth.signOut();
        setError(
          "Profil akun belum tersedia. Pastikan admin sekolah sudah menambahkan data Anda."
        );
        return;
      }

      if (profile.role !== role) {
        await supabase.auth.signOut();
        setError(
          `Akun ini terdaftar sebagai ${ROLE_LABEL[profile.role] ?? profile.role}, bukan ${ROLE_LABEL[role]}. Pilih peran yang sesuai lalu masuk kembali.`
        );
        return;
      }

      router.push(`/dashboard/${profile.role}`);
    } catch {
      setError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 rounded-xl"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]">
              <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-base font-extrabold tracking-tight text-[#0F172A]">
                TKA SD CBT
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                Try Out &amp; LMS
              </span>
            </span>
          </Link>

          <div className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#475569] shadow-[0_2px_0_0_#E2E8F0] sm:text-xs">
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-[#059669]"
              aria-hidden="true"
            />
            <span className="tabular-nums">
              Tahun Ajaran 2026/2027{" "}
              <span className="mx-0.5 text-[#94A3B8]">•</span> 2 Sesi Aktif
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-7">
        <div className="grid items-start gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8">
          <section>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#2563EB] shadow-[0_2px_0_0_#E2E8F0]">
              Persiapan TKA SD
            </div>

            <h1 className="mt-3 text-[1.7rem] font-extrabold leading-[1.12] tracking-tight text-[#0F172A] sm:text-4xl lg:text-[2.2rem]">
              Portal Try Out TKA SD &amp; Ruang Belajar Terpadu
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#475569] sm:text-[15px]">
              Latihan soal Matematika, Bahasa Indonesia, dan IPAS dengan timer
              ujian. Guru dan sekolah memantau hasil, sementara siswa tidak
              perlu khawatir kehilangan jawaban.
            </p>

            <TactileCard className="mt-5 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 sm:px-5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center rounded-md bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#1D4ED8]">
                    Contoh Soal
                  </span>
                  <span className="text-xs font-semibold text-[#64748B]">
                    Matematika • No. 12
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-bold text-[#334155] tabular-nums">
                  <Clock
                    className="h-3.5 w-3.5 text-[#64748B]"
                    aria-hidden="true"
                  />
                  01:24:50
                </span>
              </div>

              <div className="px-4 py-3.5 sm:px-5 sm:py-4">
                <p className="text-[15px] font-bold leading-relaxed text-[#0F172A] sm:text-base">
                  Hasil dari 2.450 + 1.375 − 825 adalah ...
                </p>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {QUIZ_OPTIONS.map((option) => {
                    const isSelected = selectedOption === option.key;
                    const isCorrect = option.key === CORRECT_OPTION;

                    let optionClass =
                      "border-slate-200 bg-white text-[#0F172A] shadow-[0_2px_0_0_#E2E8F0] hover:bg-slate-50";
                    let badgeClass =
                      "border-slate-200 bg-slate-100 text-slate-600";

                    if (isSelected && !isCorrect) {
                      optionClass =
                        "border-[#FCA5A5] bg-red-50 text-red-800 shadow-[0_2px_0_0_#F87171]";
                      badgeClass =
                        "border-[#DC2626] bg-[#DC2626] text-white";
                    } else if (isCorrect && selectedOption !== null) {
                      optionClass =
                        "border-[#059669] bg-[#ECFDF5] text-[#065F46] shadow-[0_2px_0_0_#047857]";
                      badgeClass =
                        "border-[#059669] bg-[#059669] text-white";
                    }

                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => setSelectedOption(option.key)}
                        aria-pressed={isSelected}
                        className={`flex w-full select-none items-center gap-3 rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-all duration-75 active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 ${optionClass}`}
                      >
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tabular-nums ${badgeClass}`}
                        >
                          {isCorrect && selectedOption !== null ? (
                            <Check className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            option.key
                          )}
                        </span>
                        <span className="tabular-nums">{option.text}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 min-h-[40px]" aria-live="polite">
                  {selectedOption === null ? (
                    <p className="text-xs leading-relaxed text-[#64748B]">
                      Klik salah satu jawaban untuk mencoba tampilan try out.
                    </p>
                  ) : selectedOption === CORRECT_OPTION ? (
                    <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-800 sm:text-[13px]">
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <p>
                        <span className="font-bold">Tepat.</span> 2.450 + 1.375
                        = 3.825, lalu dikurangi 825 menjadi 3.000.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700 sm:text-[13px]">
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <p>
                        <span className="font-bold">Belum tepat.</span> Jawaban
                        benar B (3.000). Hitung dulu 2.450 + 1.375, lalu kurangi
                        825.
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-[#059669]"
                    aria-hidden="true"
                  />
                  Tersimpan lokal
                </div>
              </div>
            </TactileCard>
          </section>

          <section aria-label="Panel login">
            <TactileCard className="p-5 sm:p-5">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                  Masuk ke Portal
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#475569]">
                  Pilih peran akun, lalu isi data yang terdaftar di sekolah.
                </p>
              </div>

              <div
                className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
                role="group"
                aria-label="Pilih peran pengguna"
              >
                {ROLE_ORDER.map((roleKey) => {
                  const roleMeta = ROLE_META[roleKey];
                  const Icon = roleMeta.icon;
                  const isActive = role === roleKey;

                  return (
                    <button
                      key={roleKey}
                      type="button"
                      aria-pressed={isActive}
                      disabled={loading}
                      onClick={() => handleRoleChange(roleKey)}
                      className={[
                        "flex select-none flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-bold transition-all duration-75 active:translate-y-[3px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 disabled:pointer-events-none disabled:opacity-60",
                        isActive
                          ? "border-[#1E40AF] bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]"
                          : "border-[#E2E8F0] bg-white text-[#475569] shadow-[0_3px_0_0_#E2E8F0] hover:bg-slate-50 hover:text-[#0F172A]",
                      ].join(" ")}
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      {roleMeta.label}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={handleSubmit}
                className="mt-4 space-y-3.5"
                noValidate
              >
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="mb-1.5 block text-xs font-bold text-[#334155]"
                  >
                    {meta.fieldLabel}
                  </label>
                  <input
                    id="login-identifier"
                    name="identifier"
                    type="text"
                    inputMode={isSiswa ? "text" : "email"}
                    autoComplete={isSiswa ? "username" : "email"}
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={meta.placeholder}
                    value={identifier}
                    disabled={loading}
                    onChange={(event) => {
                      setIdentifier(event.target.value);
                      if (error) setError(null);
                    }}
                    className={INPUT_CLASS}
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#64748B]">
                    {meta.helper}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-bold text-[#334155]"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Masukkan kata sandi"
                      value={password}
                      disabled={loading}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        if (error) setError(null);
                      }}
                      className={`${INPUT_CLASS} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? "Sembunyikan kata sandi"
                          : "Tampilkan kata sandi"
                      }
                      className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-red-700 sm:text-sm"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{error}</span>
                  </div>
                ) : null}

                <TactileButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                >
                  {loading
                    ? "Memeriksa akun..."
                    : `Masuk sebagai ${meta.label}`}
                </TactileButton>
              </form>

              <div className="mt-3.5 space-y-1 text-center text-xs leading-relaxed text-[#64748B]">
                <p>Lupa kata sandi? Hubungi wali kelas atau admin sekolah.</p>
                <p>Belum punya akun? Minta admin sekolah untuk mendaftarkan akun Anda.</p>
              </div>
            </TactileCard>
          </section>
        </div>

        <div className="mt-6 grid gap-4 border-t border-[#E2E8F0] pt-5 sm:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#2563EB] shadow-[0_2px_0_0_#E2E8F0]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold text-[#0F172A]">
                    {feature.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#64748B]">
                    {feature.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-[#E2E8F0] px-4 py-3 text-center text-[11px] text-[#64748B] sm:px-6">
        © 2026 Portal CBT TKA SD &amp; LMS
      </footer>
    </div>
  );
}
