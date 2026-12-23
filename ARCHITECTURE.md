# Arsitektur & Clean Code — Website SD Negeri Harapan Bangsa

Dokumen ini menjelaskan arsitektur berlapis (*Layered Clean Architecture*), penerapan prinsip *Clean Code* (SRP, DRY, Fail-Closed), serta penerapan 4 pilar OOP yang aktif digunakan pada basis kode Next.js 16 ini.

---

## 1. Alur Arsitektur Berlapis

```mermaid
flowchart TD
    Client["Browser / Pengguna (Publik, Siswa, Admin)"] --> Proxy["Proxy & Security Layer (src/proxy.ts)"]
    Proxy --> Presentation["Presentation Layer (src/app/(public), src/app/admin, src/components)"]
    Proxy --> API["API Route Handlers (src/app/api/*)"]
    API --> Validation["Validation Layer (src/lib/validations/* - Zod)"]
    API --> Services["Service Layer (src/lib/services/*)"]
    API --> Domain["OOP Domain & Gateway Layer (src/lib/domain/*, src/lib/payment/*, src/lib/auth/*)"]
    Services --> Domain
    Services --> Repository["Repository & Storage Layer (src/lib/prisma.ts, src/lib/neon-http.ts, src/lib/storage/db.ts)"]
    Domain --> Repository
    Repository --> DB["Neon PostgreSQL (TCP / HTTPS 443 IPv4) & data/db.json"]
```

### Tanggung Jawab Tiap Lapisan

1. **Proxy & Security Layer** — [src/proxy.ts](file:///d:/weebsite-sekolahv1/src/proxy.ts)
   - Mengelola *security headers* (CSP, HSTS, X-Frame-Options, dsb.), proteksi CSRF *origin*, serta penjagaan akses rute `/admin` dan `/api/admin`.
2. **Presentation Layer** — `src/app/(public)/*`, `src/app/admin/*`, `src/components/*`
   - Fokus pada tampilan UI dan interaksi pengguna.
   - Tipe data, template awal, dan helper formulir kompleks dipisahkan dari komponen halaman (contoh: [report-form.ts](file:///d:/weebsite-sekolahv1/src/app/admin/(dashboard)/nilai/report-form.ts) dipisahkan dari [page.tsx](file:///d:/weebsite-sekolahv1/src/app/admin/(dashboard)/nilai/page.tsx)).
3. **API Route Handlers** — `src/app/api/*`
   - Tipis (*thin controller*): menangani *rate limiting*, validasi request menggunakan Zod, autentikasi/otorisasi, dan pemetaan respons standar via [api-response.ts](file:///d:/weebsite-sekolahv1/src/lib/api-response.ts).
   - Klasifikasi error database pada login diekstrak ke fungsi murni `classifyDatabaseError` di [neon-http.ts](file:///d:/weebsite-sekolahv1/src/lib/neon-http.ts) agar [login/route.ts](file:///d:/weebsite-sekolahv1/src/app/api/auth/login/route.ts) tetap bersih dan mudah dibaca.
4. **Validation & Security Utilities** — `src/lib/validations/*`, `src/lib/security/*`, [utils.ts](file:///d:/weebsite-sekolahv1/src/lib/utils.ts)
   - Skema Zod terpusat untuk PPDB, autentikasi, pembayaran, dan input admin.
   - Utilitas lintas modul ditempatkan di satu sumber kebenaran (*Single Source of Truth*) di [utils.ts](file:///d:/weebsite-sekolahv1/src/lib/utils.ts), menggunakan path impor relatif `.ts` bila dipakai oleh modul yang diuji langsung oleh `node --test`.
5. **Service & OOP Domain Layer** — `src/lib/services/*`, `src/lib/domain/*`, `src/lib/payment/*`, `src/lib/auth/*`
   - **Payment Gateway** ([gateway.ts](file:///d:/weebsite-sekolahv1/src/lib/payment/gateway.ts)): `BasePaymentGateway` → `MidtransGateway`, `XenditGateway`, `SimulationGateway` (Abstraction & Polymorphism).
   - **RBAC & Identitas Pengguna** ([rbac.ts](file:///d:/weebsite-sekolahv1/src/lib/auth/rbac.ts)): `BaseUser` → `SchoolStaffUser` (`SuperAdminUser`, `AdminUser`, `StaffUser`) dan `StudentUser` (Inheritance & Encapsulation).
   - **Entitas Akademik** ([student-report.ts](file:///d:/weebsite-sekolahv1/src/lib/domain/student-report.ts)): `BaseDomainEntity` → `SubjectGradeEntity` & `StudentReportEntity`, termasuk helper tunggal `calculateGradePredicate`.
   - **Kontrak Repository** ([base-repository.ts](file:///d:/weebsite-sekolahv1/src/lib/domain/base-repository.ts)): kontrak abstrak untuk penyimpanan domain.
6. **Repository & Storage Layer** — [prisma.ts](file:///d:/weebsite-sekolahv1/src/lib/prisma.ts), [neon-http.ts](file:///d:/weebsite-sekolahv1/src/lib/neon-http.ts), [admin-store.ts](file:///d:/weebsite-sekolahv1/src/lib/auth/admin-store.ts), [db.ts](file:///d:/weebsite-sekolahv1/src/lib/storage/db.ts)
   - Abstraksi akses data: Prisma ORM (dengan adapter Neon + preferensi IPv4), jalur cadangan SQL over HTTPS port `443` (khusus domain `.neon.tech` dengan `family: 4`), serta penyimpanan persisten `data/db.json` dengan *atomic write* (`tempFile` → `rename`).

---

## 2. Peta Direktori `src/`

| Direktori | Tanggung Jawab |
| :--- | :--- |
| `src/app/(public)/` | Halaman publik (beranda, profil, akademik, berita, pengumuman, galeri, PPDB, pembayaran, portal siswa, kontak). |
| `src/app/admin/` | Portal login & dashboard manajemen sekolah (`(dashboard)`). |
| `src/app/api/` | Endpoint REST (`admin`, `auth`, `contact`, `payment`, `ppdb`, `profile`, `siswa`, `upload`). |
| `src/components/` | Komponen UI dapat dipakai ulang (`home`, `layout`, `payment`, `ui`). |
| `src/config/` | Konfigurasi aplikasi terpusat. |
| `src/lib/auth/` | JWT, bcrypt, RBAC OOP, dan repository admin (`admin-store.ts`). |
| `src/lib/domain/` | Entitas bisnis OOP dan kontrak repository dasar. |
| `src/lib/payment/` | Implementasi adapter gateway pembayaran berbasis kelas abstrak. |
| `src/lib/security/` | Sanitasi input/CSV/URL dan helper keamanan. |
| `src/lib/services/` | Orkestrasi alur bisnis lintas modul (seperti `payments.ts`). |
| `src/lib/storage/` | Penyimpanan file-backed (`db.ts`) untuk data lokal/fallback. |
| `src/lib/validations/` | Skema validasi Zod untuk seluruh payload masuk. |

---

## 3. Prinsip Clean Code yang Diterapkan

### DRY (*Don't Repeat Yourself*) — Satu Sumber Kebenaran
| Helper | Sumber Tunggal | Dipakai Oleh |
| :--- | :--- | :--- |
| `normalizeIndonesianPhone` | [utils.ts](file:///d:/weebsite-sekolahv1/src/lib/utils.ts) | [student-login/route.ts](file:///d:/weebsite-sekolahv1/src/app/api/auth/student-login/route.ts), [ppdb/status/route.ts](file:///d:/weebsite-sekolahv1/src/app/api/ppdb/status/route.ts) |
| `getSecureRandomChars` | [utils.ts](file:///d:/weebsite-sekolahv1/src/lib/utils.ts) | `generateRegistrationNumber`, [report-form.ts](file:///d:/weebsite-sekolahv1/src/app/admin/(dashboard)/nilai/report-form.ts), [nilai/page.tsx](file:///d:/weebsite-sekolahv1/src/app/admin/(dashboard)/nilai/page.tsx) |
| `slugify` & `generateRegistrationNumber` | [utils.ts](file:///d:/weebsite-sekolahv1/src/lib/utils.ts) | [storage/db.ts](file:///d:/weebsite-sekolahv1/src/lib/storage/db.ts) & modul publik/admin |
| `calculateGradePredicate` | [student-report.ts](file:///d:/weebsite-sekolahv1/src/lib/domain/student-report.ts) | `SubjectGradeEntity` & [nilai/page.tsx](file:///d:/weebsite-sekolahv1/src/app/admin/(dashboard)/nilai/page.tsx) |
| `classifyDatabaseError` | [neon-http.ts](file:///d:/weebsite-sekolahv1/src/lib/neon-http.ts) | [auth/login/route.ts](file:///d:/weebsite-sekolahv1/src/app/api/auth/login/route.ts) |

### SRP (*Single Responsibility Principle*)
- Halaman UI admin nilai tidak lagi menyimpan definisi tipe, template mata pelajaran bawaan, dan generator form — semuanya berada di [report-form.ts](file:///d:/weebsite-sekolahv1/src/app/admin/(dashboard)/nilai/report-form.ts).
- Route login tidak lagi berisi logika klasifikasi error koneksi database secara inline — didelegasikan ke `classifyDatabaseError` di [neon-http.ts](file:///d:/weebsite-sekolahv1/src/lib/neon-http.ts).

### Konvensi Pengujian & Impor
- Unit test dijalankan dengan `npm test` (`node --test --experimental-strip-types tests/**/*.test.ts`).
- Modul di bawah `src/lib/` yang diimpor oleh `tests/` menggunakan **path impor relatif dengan ekstensi `.ts`** (contoh: `../utils.ts`, `./base-repository.ts`) agar dapat dieksekusi langsung oleh Node.js tanpa bundler.
- File aplikasi Next.js (`src/app/**`, `src/components/**`) dapat memakai alias `@/`.

---

## 4. Verifikasi Standar Sebelum Commit/Deploy

```powershell
npx tsc --noEmit
npx eslint src/lib/utils.ts src/lib/neon-http.ts src/lib/storage/db.ts
npm test
npx next build --webpack
```

Lihat juga [SECURITY_AND_CLEAN_CODE.md](file:///d:/weebsite-sekolahv1/SECURITY_AND_CLEAN_CODE.md) untuk daftar lengkap pengerasan keamanan (OWASP, CSP, rate limiting, dan sanitasi).
