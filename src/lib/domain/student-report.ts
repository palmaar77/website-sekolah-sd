/**
 * Entitas Domain Rapor & Nilai Siswa (OOP: Encapsulation & Inheritance dari BaseDomainEntity).
 */

import { BaseDomainEntity } from "./base-repository.ts";

export type GradePredicate = "A" | "B" | "C" | "D";

export interface SubjectGradeSnapshot {
  code: string;
  name: string;
  kkm: number;
  score: number;
  predicate: GradePredicate;
  competencyDesc: string;
}

export function calculateGradePredicate(score: number): GradePredicate {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  return "D";
}

/**
 * Encapsulation: Skor nilai dijaga agar selalu valid dalam rentang 0..100,
 * predikat selalu diturunkan secara konsisten dari skor.
 */
export class SubjectGradeEntity extends BaseDomainEntity<SubjectGradeSnapshot> {
  #name: string;
  #kkm: number;
  #score: number;
  #predicate: GradePredicate;
  #competencyDesc: string;

  constructor(input: {
    code: string;
    name: string;
    kkm?: number;
    score: number;
    predicate?: GradePredicate;
    competencyDesc?: string;
  }) {
    const code = (input.code || "MAPEL").trim().toUpperCase();
    super(code);
    this.#name = input.name.trim();
    this.#kkm = Math.max(0, Math.min(100, Number(input.kkm) || 75));
    this.#score = this.clampScore(input.score);
    this.#predicate = input.predicate || calculateGradePredicate(this.#score);
    this.#competencyDesc =
      input.competencyDesc?.trim() ||
      `Menunjukkan capaian pemahaman yang baik dalam pembelajaran muatan ${this.#name}.`;
  }

  private clampScore(value: number): number {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(100, num));
  }

  public getScore(): number {
    return this.#score;
  }

  public getPredicate(): GradePredicate {
    return this.#predicate;
  }

  public isPassed(): boolean {
    return this.#score >= this.#kkm;
  }

  public updateScore(newScore: number): void {
    this.#score = this.clampScore(newScore);
    this.#predicate = calculateGradePredicate(this.#score);
    this.markUpdated();
  }

  public toJSON(): SubjectGradeSnapshot {
    return {
      code: this._id,
      name: this.#name,
      kkm: this.#kkm,
      score: this.#score,
      predicate: this.#predicate,
      competencyDesc: this.#competencyDesc,
    };
  }
}

export interface StudentReportSummaryJson {
  registrationNumber: string;
  subjects: SubjectGradeSnapshot[];
  gpa: number;
  totalSubjects: number;
  updatedAt: string;
}

/**
 * Inheritance + Encapsulation: Mengelola kumpulan nilai mata pelajaran siswa dan menghitung rata-rata (GPA).
 */
export class StudentReportEntity extends BaseDomainEntity<StudentReportSummaryJson> {
  #subjects: SubjectGradeEntity[];

  constructor(registrationNumber: string, subjects: SubjectGradeEntity[], updatedAt?: string) {
    super(registrationNumber.trim().toUpperCase(), updatedAt);
    this.#subjects = [...subjects];
  }

  public getSubjects(): SubjectGradeSnapshot[] {
    return this.#subjects.map((subject) => subject.toJSON());
  }

  public getTotalSubjects(): number {
    return this.#subjects.length;
  }

  public calculateGpa(): number {
    if (this.#subjects.length === 0) return 85;
    const total = this.#subjects.reduce((acc, subject) => acc + subject.getScore(), 0);
    return Math.round((total / this.#subjects.length) * 10) / 10;
  }

  public toJSON(): StudentReportSummaryJson {
    return {
      registrationNumber: this._id,
      subjects: this.getSubjects(),
      gpa: this.calculateGpa(),
      totalSubjects: this.#subjects.length,
      updatedAt: this._updatedAt,
    };
  }
}
