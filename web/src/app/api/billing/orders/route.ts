import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

const BILLING_PROVIDER = process.env.BILLING_PAYMENT_PROVIDER?.trim() ?? "";

type PaymentOrder = {
  id: string;
  organization_id?: string;
  plan_id?: string;
  order_no: string;
  provider: string;
  amount: number;
  currency: string;
  status: string;
  payment_url?: string;
  paid_at?: string | null;
  created_at: string;
  updated_at: string;
};

export async function GET() {
  try {
    const data = await apiFetch<{ items: PaymentOrder[] }>("/billing/orders", {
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

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | {
          plan_code?: string;
          auto_renew?: boolean;
          success_url?: string;
          cancel_url?: string;
        }
      | null;
    const planCode = body?.plan_code?.trim() ?? "";
    if (!planCode) {
      return NextResponse.json(
        { code: 400100, message: "missing plan_code" },
        { status: 400 }
      );
    }

    const payload = {
      plan_code: planCode,
      auto_renew: body?.auto_renew ?? true,
      success_url: body?.success_url,
      cancel_url: body?.cancel_url,
      ...(BILLING_PROVIDER ? { provider: BILLING_PROVIDER } : {}),
    };

    const data = await apiFetch<PaymentOrder>("/billing/orders", {
      method: "POST",
      user: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return NextResponse.json({ code: 0, message: "ok", data }, { status: 201 });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
