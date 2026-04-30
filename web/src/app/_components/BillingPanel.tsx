"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchWithUserAutoRefresh } from "@/lib/clientAuth";
import { formatChinaDate } from "@/lib/datetime";
import styles from "../subscribe/page.module.css";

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
  status: string;
};

type BillingSubscription = {
  id: string;
  plan_id?: string;
  plan_code?: string;
  status: string;
  expires_at: string;
  auto_renew: boolean;
  provider: string;
};

type PaymentOrder = {
  order_no: string;
  status: string;
  payment_url?: string;
};

type ApiEnvelope<T> = {
  code: number;
  message?: string;
  data?: T;
};

const PENDING_ORDER_KEY = "ima_pending_billing_order";

function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("zh-CN", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency || "USD"} ${amount}`;
  }
}

function formatCycle(cycle: string) {
  if (cycle === "monthly") return "/月";
  if (cycle === "yearly") return "/年";
  return cycle ? `/${cycle}` : "";
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    active: "生效中",
    canceled: "已取消",
    expired: "已过期",
    pending: "待支付",
    paid: "已支付",
    failed: "失败",
    refunded: "已退款",
  };
  return labels[status] ?? status;
}

function planFeatures(plan: BillingPlan) {
  const questions =
    plan.monthly_question_limit > 0
      ? `${plan.monthly_question_limit.toLocaleString("zh-CN")} 次问答/月`
      : "不限问答次数";
  const tokens =
    plan.monthly_token_limit > 0
      ? `${plan.monthly_token_limit.toLocaleString("zh-CN")} tokens/月`
      : "不限 token";
  return [
    questions,
    tokens,
    `${plan.max_team_members} 位团队成员`,
    `${plan.max_concurrency} 路并发`,
    `${plan.model_tier} 模型档位`,
  ];
}

async function parseResponse<T>(response: Response) {
  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !json || json.code !== 0) {
    throw new Error(json?.message || "请求失败");
  }
  return json.data as T;
}

export default function BillingPanel() {
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [subscription, setSubscription] = useState<BillingSubscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const sortedPlans = useMemo(() => {
    const next = [...plans].filter((plan) => plan.status === "active");
    next.sort((a, b) => a.sort_order - b.sort_order);
    return next;
  }, [plans]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [plansData, subData] = await Promise.all([
        fetchWithUserAutoRefresh("/api/billing/plans", { method: "GET" }).then(
          (res) => parseResponse<{ items: BillingPlan[] }>(res)
        ),
        fetchWithUserAutoRefresh("/api/billing/subscription", {
          method: "GET",
        }).then((res) => parseResponse<BillingSubscription | null>(res)),
      ]);
      setPlans(Array.isArray(plansData.items) ? plansData.items : []);
      setSubscription(subData ?? null);
    } catch (err) {
      setError((err as Error)?.message || "加载订阅信息失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pendingOrderNo = window.localStorage.getItem(PENDING_ORDER_KEY);
    if (!pendingOrderNo) return;

    (async () => {
      try {
        const response = await fetchWithUserAutoRefresh(
          `/api/billing/orders/${encodeURIComponent(pendingOrderNo)}/status`,
          { method: "GET" }
        );
        const order = await parseResponse<PaymentOrder>(response);
        if (order.status === "paid") {
          window.localStorage.removeItem(PENDING_ORDER_KEY);
          setMessage("支付已完成，订阅状态已更新");
          void refresh();
        } else if (order.status !== "pending") {
          window.localStorage.removeItem(PENDING_ORDER_KEY);
          setMessage(`订单${statusLabel(order.status)}`);
        }
      } catch {
        // Keep the pending marker; user can refresh or check the order manually.
      }
    })();
  }, [refresh]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 2400);
    return () => window.clearTimeout(timer);
  }, [message]);

  const createOrder = async (plan: BillingPlan) => {
    if (busyPlan) return;
    setBusyPlan(plan.code);
    setError("");
    setMessage("");
    try {
      const origin = window.location.origin;
      const response = await fetchWithUserAutoRefresh("/api/billing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_code: plan.code,
          auto_renew: true,
          success_url: `${origin}/subscribe?billing=success`,
          cancel_url: `${origin}/subscribe?billing=cancel`,
        }),
      });
      const order = await parseResponse<PaymentOrder>(response);
      if (order.order_no) window.localStorage.setItem(PENDING_ORDER_KEY, order.order_no);
      if (order.status === "paid") {
        window.localStorage.removeItem(PENDING_ORDER_KEY);
        setMessage("支付已完成，订阅状态已更新");
        void refresh();
        return;
      }
      if (order.payment_url) {
        window.location.assign(order.payment_url);
        return;
      }
      setMessage("订单已创建，请在订单列表继续支付");
    } catch (err) {
      setError((err as Error)?.message || "创建订单失败");
    } finally {
      setBusyPlan("");
    }
  };

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>升级套餐</h1>
        <p className={styles.subtitle}>
          {subscription?.status === "active"
            ? `当前订阅${statusLabel(subscription.status)}，到期日 ${formatChinaDate(
                subscription.expires_at
              )}`
            : "选择适合当前团队的方案，完成支付后订阅会自动生效。"}
        </p>
      </header>

      {loading ? <div className={styles.state}>正在加载订阅信息…</div> : null}
      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : null}

      <div className={styles.grid} aria-label="订阅方案">
        {sortedPlans.map((plan) => {
          const current =
            subscription?.status === "active" &&
            (subscription.plan_id === plan.id || subscription.plan_code === plan.code);
          const busy = busyPlan === plan.code;
          return (
            <article
              key={plan.id}
              className={styles.plan}
              aria-label={plan.name}
            >
              <div className={styles.planTop}>
                <div className={styles.planName}>{plan.name}</div>
                <div className={styles.planPrice}>
                  {formatMoney(plan.price_amount, plan.currency)}
                  {formatCycle(plan.billing_cycle)}
                </div>
              </div>
              <ul className={styles.featureList}>
                {planFeatures(plan).map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              <button
                className={styles.planBtn}
                type="button"
                disabled={current || busy || !!busyPlan}
                onClick={() => void createOrder(plan)}
              >
                {current ? "当前方案" : busy ? "创建订单中…" : "开通订阅"}
              </button>
            </article>
          );
        })}
      </div>

      {!loading && sortedPlans.length === 0 ? (
        <div className={styles.state}>暂无可用订阅方案</div>
      ) : null}

      {message ? (
        <div className={styles.toast} aria-live="polite">
          {message}
        </div>
      ) : null}
    </>
  );
}
