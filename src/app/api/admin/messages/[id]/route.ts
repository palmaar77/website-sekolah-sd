import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { sanitizeInput } from "@/lib/security/sanitize";
import { apiBadRequest, apiSuccess, handleApiError } from "@/lib/api-response";

const patchMessageSchema = z.object({
  isRead: z.boolean().optional(),
  replyNotes: z.string().max(1000).nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(["SUPER_ADMIN", "ADMIN", "STAFF"]);
    const { id } = await params;
    const body = await request.json();
    const parsed = patchMessageSchema.safeParse(body);

    if (!parsed.success) {
      return apiBadRequest("Data pembaruan pesan tidak valid.");
    }

    const updated = await prisma.contactMessage.update({
      where: { id },
      data: {
        isRead: parsed.data.isRead !== undefined ? parsed.data.isRead : true,
        replyNotes: parsed.data.replyNotes
          ? sanitizeInput(parsed.data.replyNotes)
          : undefined,
      },
    });

    return apiSuccess(updated);
  } catch (error: unknown) {
    return handleApiError(error, "Gagal memperbarui status pesan");
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(["SUPER_ADMIN", "ADMIN"]);
    const { id } = await params;
    await prisma.contactMessage.delete({ where: { id } });
    return apiSuccess({ message: "Pesan berhasil dihapus" });
  } catch (error: unknown) {
    return handleApiError(error, "Gagal menghapus pesan");
  }
}
