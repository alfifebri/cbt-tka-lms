# Portal CBT Try Out TKA SD & LMS

Aplikasi web **Computer-Based Test (CBT)** dan **Learning Management System (LMS)** multi-role untuk pelaksanaan Try Out TKA tingkat SD. Dirancang dengan tampilan bersih, *tactile 3D* ringan (*zero-blur*), ramah perangkat spesifikasi rendah, serta pemisahan hak akses di sisi database dan server.

## Fitur Utama per Role

| Role | Route | Fitur Utama |
| :--- | :--- | :--- |
| **Admin** | `/dashboard/admin` | Ringkasan KPI & distribusi kloter, manajemen Sesi & Kloter (aktif/nonaktif), Kelola Sekolah, Import Peserta massal (`.xlsx`/`.xls`/`.csv` + template), Tambah Siswa Manual via API terproteksi, ubah kloter per baris, serta Rekap & Ekspor Excel. |
| **Guru** | `/dashboard/guru` | CRUD Bank Soal (upload gambar hybrid atau link, tingkat kesulitan, pembahasan opsional), Import Soal massal Excel/CSV dengan preview & validasi, CRUD Materi LMS hybrid (upload PDF/Modul/Video atau link YouTube/eksternal), dan rekap Hasil Siswa sekolah terkait + ekspor `.xlsx`. |
| **Sekolah** | `/dashboard/sekolah` | Monitoring nilai & KPI per sekolah, tabel peringkat peserta dengan filter sesi/kelas, daftar siswa beserta kloter sesinya, dan ekspor laporan `.xlsx`. |
| **Siswa** | `/dashboard/siswa` & `/ujian/[sessionId]` | Login berbasis NISN dengan pembatasan kloter opsional (`assigned_session` / Mode Terbuka), akses Materi LMS, layar ujian fokus (*Mode Zen*) dengan auto-save lokal, tampilan gambar soal, serta review pembahasan pasca-submit. |

## Arsitektur & Keamanan

- **Proteksi Kunci Jawaban & Pembahasan:** Halaman ujian siswa tidak melakukan query langsung ke tabel `questions`. Kunci jawaban (`correct_key`) dan pembahasan (`explanation`) hanya bisa diambil lewat RPC `get_attempt_review` setelah ujian tercatat terkumpul (`submitted_at` terisi).
- **Endpoint Admin Terproteksi:** `POST /api/admin/import-students` memverifikasi Bearer token dan mengecek `role = 'admin'` pada tabel `public.profiles` menggunakan Supabase admin client (`service_role`). Pada deploy demo publik tanpa `SUPABASE_SERVICE_ROLE_KEY`, endpoint otomatis mengembalikan status `503` agar pembuatan akun tidak bisa disalahgunakan.
- **Upload Media Hybrid & Hemat Kuota:** File gambar soal disimpan di bucket `question-images` (maks. 5 MB) dan materi PDF/Modul/Video di bucket `lms-materials` (PDF/Modul maks. 10 MB, Video maks. 20 MB dengan rekomendasi link YouTube Unlisted untuk durasi panjang). File lama dibersihkan secara *best-effort* saat data diganti atau dihapus.
- **Ringan untuk Perangkat Sekolah:** Menggunakan komponen Tailwind CSS tanpa *blur* berat atau library UI besar, dengan *auto-save* lokal dan *batch sync* saat ujian berlangsung.

## Tech Stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS v4
- **Backend & Database:** Supabase (PostgreSQL, Auth, Row Level Security, RPC, Storage)
- **Utilitas:** `lucide-react`, `xlsx` (import/export Excel & CSV di browser)
- **Deployment Target:** Vercel (Free Tier)

## Menjalankan Secara Lokal

1. **Clone repository dan install dependency**
   ```bash
   git clone [https://github.com/alfifebri/cbt-tka-lms.git](https://github.com/alfifebri/cbt-tka-lms.git)
   cd cbt-tka-lms
   npm install
   ```

2. **Konfigurasi Environment Variables**

   Buat file `.env.local` di root proyek:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=[https://your-project.supabase.co](https://your-project.supabase.co)
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_publishable_or_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_secret_or_service_role_key
   ```
   > `SUPABASE_SERVICE_ROLE_KEY` wajib hanya jika fitur **Import Peserta Massal** dan **Tambah Siswa Manual** di Panel Admin diaktifkan. **Jangan pernah commit `.env.local` ke repository.**

3. **Kebutuhan Skema Supabase**

   Pastikan project Supabase memiliki:
   - **Tabel:** `schools`, `profiles`, `subjects`, `questions` (termasuk kolom `explanation`), `exam_sessions`, `exam_attempts`, dan `lms_materials`.
   - **Fungsi RPC:** `get_my_role()` dan `get_attempt_review(p_session_id uuid)`.
   - **Storage Buckets (Public):** `lms-materials` dan `question-images` beserta policy RLS untuk `admin` & `guru`.

4. **Jalankan server development**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000` di browser.

## Rencana Pengembangan

- Pengelompokan soal per paket Try Out (bukan hanya per mata pelajaran) agar riwayat beberapa seri Try Out tetap terpisah rapi.
- Penambahan tautan **Live Demo** dan screenshot antarmuka setelah deployment publik.

## Developer

**Alfi Febriawan** — [GitHub](https://github.com/alfifebri)