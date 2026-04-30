import { adminJson } from "../../_shared/proxy";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ planCode: string }> }
) {
  const { planCode } = await params;
  const code = planCode?.trim?.() ?? "";
  return adminJson(
    `/admin/subscription-plans/${encodeURIComponent(code)}`,
    "PATCH",
    request
  );
}
