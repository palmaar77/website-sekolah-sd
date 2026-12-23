/**
 * Definisi tipe, template mata pelajaran default, dan helper formulir rapor siswa.
 * Diekstrak dari halaman admin nilai agar komponen UI tetap ringkas (Single Responsibility).
 */

import type { GradePredicate } from "@/lib/domain/student-report";
import { getSecureRandomChars } from "@/lib/utils";

export interface StudentSummary {
  registrationNumber: string;
  fullName: string;
  className: string;
  semester: string;
  gpa: number;
  rank: string;
  status: string;
}

export interface SubjectGrade {
  code: string;
  name: string;
  kkm: number;
  score: number;
  predicate: GradePredicate;
  competencyDesc: string;
}

export interface StudentReportDetail {
  registrationNumber: string;
  fullName: string;
  nisn: string;
  className: string;
  semester: string;
  academicYear: string;
  phase: string;
  homeroomTeacher: string;
  homeroomTeacherNip: string;
  gpa: number;
  rank: string;
  totalSubjects: number;
  status: string;
  attendance: {
    sakit: number;
    izin: number;
    tanpaKeterangan: number;
  };
  extracurriculars: Array<{
    name: string;
    predicate: string;
    notes: string;
  }>;
  teacherNotes: string;
  subjects: SubjectGrade[];
  updatedAt: string;
}

export interface AvailableStudent {
  registrationNumber: string;
  fullName: string;
  nisn: string;
  className: string;
}

export interface CreateReportForm {
  registrationNumber: string;
  fullName: string;
  nisn: string;
  className: string;
  semester: string;
  academicYear: string;
  phase: string;
  homeroomTeacher: string;
  homeroomTeacherNip: string;
  subjects: SubjectGrade[];
  attendance: {
    sakit: number;
    izin: number;
    tanpaKeterangan: number;
  };
  extracurriculars: Array<{
    name: string;
    predicate: string;
    notes: string;
  }>;
  teacherNotes: string;
}

export const DEFAULT_NEW_SUBJECTS: SubjectGrade[] = [
  {
    code: "PAI",
    name: "Pendidikan Agama dan Budi Pekerti",
    kkm: 75,
    score: 88,
    predicate: "B",
    competencyDesc:
      "Sangat baik dalam memahami kisah keteladanan para nabi dan mempraktikkan tata cara doa sehari-hari dengan tertib.",
  },
  {
    code: "PPKN",
    name: "Pendidikan Pancasila",
    kkm: 75,
    score: 87,
    predicate: "B",
    competencyDesc:
      "Menunjukkan pemahaman yang baik tentang simbol sila Pancasila serta aktif menerapkan sikap gotong royong di lingkungan kelas.",
  },
  {
    code: "BIND",
    name: "Bahasa Indonesia",
    kkm: 75,
    score: 86,
    predicate: "B",
    competencyDesc:
      "Terampil dalam melafalkan intonasi membaca teks narasi pendek dan mampu menulis kalimat sederhana dengan ejaan yang rapi.",
  },
  {
    code: "MTK",
    name: "Matematika",
    kkm: 75,
    score: 85,
    predicate: "B",
    competencyDesc:
      "Menguasai konsep penjumlahan dan pengurangan bilangan cacah sampai 100 dengan pemecahan masalah kontekstual.",
  },
  {
    code: "IPAS",
    name: "Ilmu Pengetahuan Alam dan Sosial (IPAS)",
    kkm: 75,
    score: 89,
    predicate: "B",
    competencyDesc:
      "Sangat aktif dalam mengamati siklus makhluk hidup di sekitar taman sekolah dan peduli terhadap kebersihan lingkungan.",
  },
  {
    code: "PJOK",
    name: "Pendidikan Jasmani, Olahraga, dan Kesehatan",
    kkm: 75,
    score: 90,
    predicate: "A",
    competencyDesc:
      "Sangat terampil dalam mempraktikkan gerak dasar lokomotor, non-lokomotor, dan manipulatif dengan penuh sportivitas.",
  },
  {
    code: "SENI",
    name: "Seni Rupa dan Prakarya",
    kkm: 75,
    score: 86,
    predicate: "B",
    competencyDesc:
      "Kreatif dalam memadukan warna pada karya kolase bahan alam dan memiliki kerapian yang konsisten.",
  },
  {
    code: "BING",
    name: "Bahasa Inggris Dasar",
    kkm: 75,
    score: 84,
    predicate: "B",
    competencyDesc:
      "Mampu merespons sapaan sederhana (greetings) dan menyebutkan kosakata benda di dalam kelas dengan percaya diri.",
  },
];

export function generateRandomNisn(): string {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  const sevenDigits = 1000000 + (buf[0] % 9000000);
  return `012${sevenDigits}`;
}

export function getInitialCreateForm(): CreateReportForm {
  const randomChars = getSecureRandomChars(5);
  return {
    registrationNumber: `PPDB-2025-${randomChars}`,
    fullName: "",
    nisn: generateRandomNisn(),
    className: "Kelas 1 (Fase A) - Merdeka",
    semester: "Semester Ganjil",
    academicYear: "2024/2025",
    phase: "Fase A (Kelas 1 - 2 SD)",
    homeroomTeacher: "Hj. Nurul Aini, S.Pd., M.Pd.",
    homeroomTeacherNip: "19820415 200801 2 009",
    subjects: DEFAULT_NEW_SUBJECTS.map((subject) => ({ ...subject })),
    attendance: {
      sakit: 0,
      izin: 0,
      tanpaKeterangan: 0,
    },
    extracurriculars: [
      {
        name: "Pramuka Siaga",
        predicate: "Sangat Baik",
        notes: "Disiplin, rajin mengikuti latihan mingguan, dan mandiri.",
      },
      {
        name: "Seni Musik & Tari Tradisional",
        predicate: "Baik",
        notes: "Mampu mengikuti ritme irama musik dengan harmonis.",
      },
    ],
    teacherNotes:
      "Ananda memiliki motivasi belajar yang tinggi, berakhlak mulia, dan aktif saat pembelajaran di kelas. Pertahankan semangat belajarmu!",
  };
}
