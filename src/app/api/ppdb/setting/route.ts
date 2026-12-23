import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getPPDBSetting, updatePPDBSetting } from "@/lib/storage/db";
import { requireAuth } from "@/lib/auth/session";
import { sanitizeInput, sanitizeSafeUrl } from "@/lib/security/sanitize";

const ppdbSettingPatchSchema = z.object({
  academicYear: z.string().min(4).max(32).optional(),
  isOpen: z.boolean().optional(),
  quota: z.coerce.number().int().min(1).max(5000).optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  announcementDate: z.string().nullable().optional(),
  guideBookUrl: z.string().nullable().optional(),
  requirements: z.string().max(5000).optional(),
  flowDescription: z.string().max(5000).optional(),
});

/**
 * GET /api/ppdb/setting
 * Mengambil informasi pengaturan PPDB (status buka/tutup, kuota, persyaratan, alur).
 * Dapat diakses publik oleh halaman formulir dan informasi PPDB.
 */
export async function GET() {
  try {
    const setting = getPPDBSetting();
    return NextResponse.json({
      success: true,
      data: setting,
    });
  } catch (error) {
    console.error("GET /api/ppdb/setting error:", error);
    return NextResponse.json(
      { success: false, message: "Gagal mengambil pengaturan PPDB." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/ppdb/setting
 * Mengubah pengaturan PPDB (termasuk membuka atau menutup pendaftaran secara nyata).
 * Memerlukan otentikasi role admin / staff.
 */
export async function PATCH(request: NextRequest) {
  try {
    await requireAuth(["SUPER_ADMIN", "ADMIN"]);
    const body = await request.json();
    const parsed = ppdbSettingPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Data pengaturan PPDB tidak valid.",
          errors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const cleanPatch = {
      ...(input.academicYear !== undefined
        ? { academicYear: sanitizeInput(input.academicYear) }
        : {}),
      ...(input.isOpen !== undefined ? { isOpen: input.isOpen } : {}),
      ...(input.quota !== undefined ? { quota: input.quota } : {}),
      ...(input.startDate !== undefined ? { startDate: input.startDate || "" } : {}),
      ...(input.endDate !== undefined ? { endDate: input.endDate || "" } : {}),
      ...(input.announcementDate !== undefined
        ? { announcementDate: input.announcementDate || "" }
        : {}),
      ...(input.guideBookUrl !== undefined
        ? { guideBookUrl: sanitizeSafeUrl(input.guideBookUrl) || "" }
        : {}),
      ...(input.requirements !== undefined
        ? { requirements: sanitizeInput(input.requirements) }
        : {}),
      ...(input.flowDescription !== undefined
        ? { flowDescription: sanitizeInput(input.flowDescription) }
        : {}),
    };

    const updated = updatePPDBSetting(cleanPatch);

    // Sinkronkan juga ke PostgreSQL (Prisma) agar halaman publik /ppdb selalu konsisten
    try {
      await prisma.pPDBSetting.upsert({
        where: { id: "default-ppdb" },
        update: {
          academicYear: updated.academicYear,
          isOpen: updated.isOpen,
          quota: updated.quota,
          startDate: updated.startDate ? new Date(updated.startDate) : null,
          endDate: updated.endDate ? new Date(updated.endDate) : null,
          announcementDate: updated.announcementDate
            ? new Date(updated.announcementDate)
            : null,
          guideBookUrl: updated.guideBookUrl || null,
          requirements: updated.requirements,
          flowDescription: updated.flowDescription,
        },
        create: {
          id: "default-ppdb",
          academicYear: updated.academicYear,
          isOpen: updated.isOpen,
          quota: updated.quota,
          startDate: updated.startDate ? new Date(updated.startDate) : null,
          endDate: updated.endDate ? new Date(updated.endDate) : null,
          announcementDate: updated.announcementDate
            ? new Date(updated.announcementDate)
            : null,
          guideBookUrl: updated.guideBookUrl || null,
          requirements: updated.requirements,
          flowDescription: updated.flowDescription,
        },
      });
    } catch {
      // PostgreSQL offline; data tetap tersimpan di persistent file storage
    }

    revalidatePath("/");
    revalidatePath("/ppdb");
    revalidatePath("/ppdb/daftar");

    return NextResponse.json({
      success: true,
      message: "Pengaturan PPDB berhasil disimpan ke sistem.",
      data: updated,
    });
  } catch (error: any) {
    if (error.message === "UNAUTHORIZED" || error.name === "AuthorizationError") {
      return NextResponse.json(
        { success: false, message: "Akses ditolak. Anda tidak memiliki izin mengubah pengaturan." },
        { status: 403 }
      );
    }
    console.error("PATCH /api/ppdb/setting error:", error);
    return NextResponse.json(
      { success: false, message: "Gagal memperbarui pengaturan PPDB." },
      { status: 500 }
    );
  }
}
