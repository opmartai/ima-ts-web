import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type BillingSubscription = {
  id: string;
  organization_id: string;
  plan_id: string;
  status: string;
  started_at: string;
  expires_at: string;
  canceled_at: string | null;
  auto_renew: boolean;
  provider: string;
  stripe_subscription_id?: string;
  created_at: string;
  updated_at: string;
};

export async function GET() {
  try {
    const data = await apiFetch<BillingSubscription | null>(
      "/billing/subscription",
      { method: "GET", user: true }
    );
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
