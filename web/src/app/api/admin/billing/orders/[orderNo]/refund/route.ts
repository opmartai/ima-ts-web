import { adminJson } from "../../../../_shared/proxy";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orderNo: string }> }
) {
  const { orderNo } = await params;
  const id = orderNo?.trim?.() ?? "";
  return adminJson(
    `/admin/billing/orders/${encodeURIComponent(id)}/refund`,
    "POST",
    request
  );
}
