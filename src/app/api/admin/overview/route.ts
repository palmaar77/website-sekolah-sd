import { requireAuth } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import {
  getAllNews,
  getActiveAnnouncements,
  getGalleries,
  getPPDBRegistrations,
} from "@/lib/storage/db";

export async function GET() {
  try {
    await requireAuth();

    try {
      const [
        newsCount,
        announcementCount,
        galleryCount,
        teacherCount,
        ppdbTotal,
        ppdbPending,
        ppdbVerifying,
        ppdbAccepted,
        ppdbRejected,
        unreadMessages,
        recentPPDB,
        recentLogs,
      ] = await Promise.all([
        prisma.news.count(),
        prisma.announcement.count({ where: { isActive: true } }),
        prisma.gallery.count(),
        prisma.teacher.count({ where: { isActive: true } }),
        prisma.pPDBRegistration.count(),
        prisma.pPDBRegistration.count({ where: { status: "PENDING" } }),
        prisma.pPDBRegistration.count({ where: { status: "VERIFYING" } }),
        prisma.pPDBRegistration.count({ where: { status: "ACCEPTED" } }),
        prisma.pPDBRegistration.count({ where: { status: "REJECTED" } }),
        prisma.contactMessage.count({ where: { isRead: false } }),
        prisma.pPDBRegistration.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            registrationNumber: true,
            fullName: true,
            path: true,
            status: true,
            createdAt: true,
          },
        }),
        prisma.activityLog.findMany({
          take: 6,
          orderBy: { createdAt: "desc" },
        }),
      ]);

      return apiSuccess({
        stats: {
          newsCount,
          announcementCount,
          galleryCount,
          teacherCount,
          ppdbTotal,
          ppdbPending,
          ppdbVerifying,
          ppdbAccepted,
          ppdbRejected,
          unreadMessages,
        },
        recentPPDB,
        recentLogs,
      });
    } catch {
      // Fallback jujur dari penyimpanan persisten lokal (data/db.json) bila PostgreSQL offline
      const allNews = getAllNews();
      const activeAnnouncements = getActiveAnnouncements();
      const allGalleries = getGalleries();
      const allPPDB = getPPDBRegistrations({ page: 1, limit: 1000 });
      const pendingCount = allPPDB.data.filter((r) => r.status === "PENDING").length;
      const verifyingCount = allPPDB.data.filter((r) => r.status === "VERIFYING").length;
      const acceptedCount = allPPDB.data.filter((r) => r.status === "ACCEPTED").length;
      const rejectedCount = allPPDB.data.filter((r) => r.status === "REJECTED").length;

      return apiSuccess({
        degraded: true,
        stats: {
          newsCount: allNews.length,
          announcementCount: activeAnnouncements.length,
          galleryCount: allGalleries.length,
          teacherCount: 0,
          ppdbTotal: allPPDB.total,
          ppdbPending: pendingCount,
          ppdbVerifying: verifyingCount,
          ppdbAccepted: acceptedCount,
          ppdbRejected: rejectedCount,
          unreadMessages: 0,
        },
        recentPPDB: allPPDB.data.slice(0, 5).map((r) => ({
          id: r.id,
          registrationNumber: r.registrationNumber,
          fullName: r.fullName,
          path: r.path,
          status: r.status,
          createdAt: r.createdAt,
        })),
        recentLogs: [],
      });
    }
  } catch (error: unknown) {
    return handleApiError(error, "Kesalahan server saat memuat overview");
  }
}
