import { NextRequest, NextResponse } from "next/server";
import { STUDENT_COOKIE_NAME, shouldUseSecureCookie } from "@/lib/auth/jwt";

export async function POST(request: NextRequest) {
  const response = NextResponse.json({
    success: true,
    message: "Berhasil keluar dari portal siswa.",
  });

  response.cookies.set({
    name: STUDENT_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: shouldUseSecureCookie(request),
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });

  return response;
}
