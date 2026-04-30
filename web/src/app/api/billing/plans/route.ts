import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type BillingPlan = {
  id: string;
  code: string;
  name: string;
  billing_cycle: string;
  price_amount: number;
  currency: string;
  monthly_question_limit: number;
  monthly_token_limit: number;
  max_concurrency: number;
  max_team_members: number;
  model_tier: string;
  sort_order: number;
  stripe_price_id?: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export async function GET() {
  try {
    const data = await apiFetch<{ items: BillingPlan[] }>("/billing/plans", {
      method: "GET",
      user: true,
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
