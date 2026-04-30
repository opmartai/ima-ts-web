import { forwardBillingWebhook } from "../_shared/forward";

export async function POST(request: Request) {
  return forwardBillingWebhook(request, "/billing/webhooks/payment");
}
