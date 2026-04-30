import { adminGet, adminJson } from "../_shared/proxy";

export async function GET() {
  return adminGet("/admin/subscription-plans");
}

export async function POST(request: Request) {
  return adminJson("/admin/subscription-plans", "POST", request);
}
