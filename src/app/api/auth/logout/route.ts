import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, shouldUseSecureCookie } from "@/lib/auth/jwt";

export async function POST(request: NextRequest) {
  const response = NextResponse.json({
    success: true,
    message: "Logout berhasil",
  });

  // Hapus cookie session
  response.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: shouldUseSecureCookie(request),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}
