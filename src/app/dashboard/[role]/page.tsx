import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import TactileCard from "@/components/ui/TactileCard";
import type { UserRole } from "@/types/database";

export const metadata: Metadata = {
  title: "Dashboard | Portal CBT Try Out TKA SD & LMS",
};

const ROLE_LABEL: Record<UserRole, string> = {
  siswa: "Siswa",
  guru: "Guru",
  sekolah: "Sekolah",
  admin: "Admin",
};

function isUserRole(value: string): value is UserRole {
  return value in ROLE_LABEL;
}

async function DashboardContent({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  const { role } = await params;
  const validRole = isUserRole(role) ? role : null;
  const label = validRole ? ROLE_LABEL[validRole] : "Tidak dikenal";

  return (
    <TactileCard className="w-full max-w-md p-6 text-center sm:p-8">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_3px_0_0_#1E40AF]">
        <ShieldCheck className="h-6 w-6" aria-hidden="true" />
      </div>

      <p className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
        Dashboard {label}
      </p>
      <h1 className="mt-1 text-xl font-extrabold tracking-tight text-[#0F172A]">
        Halaman dashboard sedang disiapkan
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-[#475569]">
        {validRole
          ? `Login berhasil. Route /dashboard/${validRole} sudah aktif, tetapi isi dashboard ${label.toLowerCase()} belum dibuat pada tahap ini.`
          : `Role "${role}" tidak dikenal. Gunakan salah satu route: /dashboard/siswa, /dashboard/guru, /dashboard/sekolah, atau /dashboard/admin.`}
      </p>

      <Link
        href="/"
        className="mt-6 inline-flex h-11 select-none items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-5 text-sm font-semibold text-[#0F172A] shadow-[0_4px_0_0_#E2E8F0] transition-all duration-75 hover:bg-slate-50 active:translate-y-[4px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Kembali ke Portal
      </Link>
    </TactileCard>
  );
}

function DashboardFallback() {
  return (
    <TactileCard className="w-full max-w-md p-6 text-center sm:p-8">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] shadow-[0_3px_0_0_#E2E8F0]">
        <ShieldCheck className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="text-sm font-semibold text-[#475569]">
        Memuat dashboard...
      </p>
    </TactileCard>
  );
}

export default function DashboardPlaceholderPage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <Suspense fallback={<DashboardFallback />}>
        <DashboardContent params={params} />
      </Suspense>
    </main>
  );
}
