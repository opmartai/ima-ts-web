import { NextResponse } from "next/server";
import { adminErrorResponse, adminGet } from "../_shared/proxy";
import { apiFetch } from "@/lib/backend";

export async function GET() {
  return adminGet("/admin/documents");
}

export async function POST(request: Request) {
  try {
    const body = await request.formData();
    const data = await apiFetch("/admin/documents", {
      method: "POST",
      admin: true,
      body,
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
