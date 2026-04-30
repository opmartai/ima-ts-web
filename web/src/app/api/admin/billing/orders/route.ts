import { adminGet } from "../../_shared/proxy";

export async function GET() {
  return adminGet("/admin/billing/orders");
}
