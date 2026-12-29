import { createClient, type AuthError, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

interface ImportErrorItem {
  row: number;
  nisn: string;
  message: string;
}

interface SchoolRow {
  id: string;
  npsn: string | null;
}

function normalizeString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function parseAssignedSession(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined) return null;
  const text = normalizeString(value);
  if (!text) return null;
  const parsed = Number(text);
  if (parsed === 1 || parsed === 2) return parsed;
  return "invalid";
}

function isEmailExistsError(error: AuthError): boolean {
  if (error.code === "email_exists" || error.code === "user_already_exists") {
    return true;
  }
  const message = error.message.toLowerCase();
  return (
    message.includes("already") &&
    (message.includes("registered") ||
      message.includes("exists") ||
      message.includes("email"))
  );
}

async function findUserByEmail(
  admin: SupabaseClient,
  email: string
): Promise<{ id: string } | null> {
  const perPage = 1000;
  const target = email.toLowerCase();

  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error || !data) return null;

    const match = data.users.find(
      (user) => user.email?.toLowerCase() === target
    );
    if (match) return { id: match.id };
    if (data.users.length < perPage) break;
  }

  return null;
}

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return NextResponse.json(
      {
        error:
          "Konfigurasi Supabase belum lengkap. Periksa NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      },
      { status: 500 }
    );
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY belum diatur di .env.local untuk membuat akun login otomatis.",
      },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return NextResponse.json(
      { error: "Sesi admin tidak ditemukan. Silakan masuk kembali." },
      { status: 401 }
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: userError } =
    await adminClient.auth.getUser(token);

  if (userError || !userData.user) {
    console.error(
      "Verifikasi token admin gagal:",
      userError?.message ?? "Pengguna tidak ditemukan."
    );
    return NextResponse.json(
      { error: "Sesi admin tidak valid atau sudah berakhir." },
      { status: 401 }
    );
  }

  const adminUserId = userData.user.id;
  const { data: adminProfile, error: adminProfileError } = await adminClient
    .from("profiles")
    .select("id, role")
    .eq("id", adminUserId)
    .maybeSingle();

  if (adminProfileError) {
    console.error("Gagal memuat profil admin:", {
      userId: adminUserId,
      code: adminProfileError.code,
      message: adminProfileError.message,
      details: adminProfileError.details,
      hint: adminProfileError.hint,
    });
    return NextResponse.json(
      {
        error:
          adminProfileError.message || "Profil admin gagal dimuat dari server.",
      },
      { status: 500 }
    );
  }

  const profile = adminProfile as {
    id?: string;
    role?: string | null;
  } | null;
  const profileRole = profile?.role?.toLowerCase();

  if (!profile || profileRole !== "admin") {
    console.error("Akses admin ditolak:", {
      userId: adminUserId,
      role: profile?.role ?? null,
    });
    return NextResponse.json(
      { error: "Akses ditolak. Fitur ini hanya untuk admin." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Format permintaan tidak valid." },
      { status: 400 }
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    !Array.isArray((body as { students?: unknown }).students)
  ) {
    return NextResponse.json(
      { error: "Format permintaan tidak valid. Sertakan array students." },
      { status: 400 }
    );
  }

  const students = (body as { students: unknown[] }).students;

  const { data: schoolRows, error: schoolError } = await adminClient
    .from("schools")
    .select("id, npsn");

  if (schoolError) {
    return NextResponse.json(
      { error: "Data sekolah gagal dimuat dari server." },
      { status: 500 }
    );
  }

  const schoolByNpsn = new Map<string, string>();
  for (const school of (schoolRows ?? []) as SchoolRow[]) {
    const npsn = normalizeString(school.npsn);
    if (npsn) schoolByNpsn.set(npsn, school.id);
  }

  let created = 0;
  let skipped = 0;
  const errors: ImportErrorItem[] = [];

  for (let index = 0; index < students.length; index += 1) {
    const rowNumber = index + 1;
    const raw = students[index];

    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push({
        row: rowNumber,
        nisn: "",
        message: "Format baris tidak valid.",
      });
      continue;
    }

    const record = raw as Record<string, unknown>;
    const full_name = normalizeString(record.full_name);
    const nisn = normalizeString(record.nisn);
    const class_name = normalizeString(record.class_name);
    const npsn = normalizeString(record.npsn);
    const password =
      typeof record.password === "string" ? record.password : "";

    if (!full_name) {
      errors.push({
        row: rowNumber,
        nisn,
        message: "Nama lengkap wajib diisi.",
      });
      continue;
    }

    if (!nisn) {
      errors.push({
        row: rowNumber,
        nisn,
        message: "NISN wajib diisi.",
      });
      continue;
    }

    if (!/^\d+$/.test(nisn)) {
      errors.push({
        row: rowNumber,
        nisn,
        message: "NISN harus berupa angka.",
      });
      continue;
    }

    if (!npsn) {
      errors.push({
        row: rowNumber,
        nisn,
        message: "NPSN sekolah wajib diisi.",
      });
      continue;
    }

    const schoolId = schoolByNpsn.get(npsn);
    if (!schoolId) {
      errors.push({
        row: rowNumber,
        nisn,
        message: "NPSN tidak ditemukan di data sekolah.",
      });
      continue;
    }

    const assigned_session = parseAssignedSession(record.assigned_session);
    if (assigned_session === "invalid") {
      errors.push({
        row: rowNumber,
        nisn,
        message: "Kloter sesi harus kosong, 1, atau 2.",
      });
      continue;
    }

    if (password.length < 6) {
      errors.push({
        row: rowNumber,
        nisn,
        message: "Kata sandi minimal 6 karakter.",
      });
      continue;
    }

    const email = `${nisn}@siswa.tka.local`;
    let userId: string | undefined;
    let existingAccount = false;

    const { data: createData, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (createError) {
      if (!isEmailExistsError(createError)) {
        errors.push({
          row: rowNumber,
          nisn,
          message: `Akun gagal dibuat: ${createError.message}`,
        });
        continue;
      }

      const existingUser = await findUserByEmail(adminClient, email);
      if (!existingUser) {
        errors.push({
          row: rowNumber,
          nisn,
          message: "Email sudah terdaftar tetapi akun tidak ditemukan.",
        });
        continue;
      }

      userId = existingUser.id;
      existingAccount = true;
    } else {
      userId = createData.user?.id;
    }

    if (!userId) {
      errors.push({
        row: rowNumber,
        nisn,
        message: "Akun gagal dibuat: ID pengguna tidak tersedia.",
      });
      continue;
    }

    const { error: profileError } = await adminClient.from("profiles").upsert(
      {
        id: userId,
        role: "siswa",
        full_name,
        nisn,
        class_name,
        school_id: schoolId,
        assigned_session,
      },
      { onConflict: "id" }
    );

    if (profileError) {
      errors.push({
        row: rowNumber,
        nisn,
        message: existingAccount
          ? `Profil siswa gagal diperbarui: ${profileError.message}`
          : `Akun dibuat, tetapi profil gagal disimpan: ${profileError.message}`,
      });
      continue;
    }

    if (existingAccount) {
      skipped += 1;
    } else {
      created += 1;
    }
  }

  return NextResponse.json({ created, skipped, errors });
}
