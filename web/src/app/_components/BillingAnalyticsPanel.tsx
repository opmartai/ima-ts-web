"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchWithUserAutoRefresh } from "@/lib/clientAuth";
import { formatChinaDateTime } from "@/lib/datetime";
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
  id: string;
  plan_id?: string;
  plan_code?: string;
  plan_name?: string;
  order_no: string;
  provider: string;
  amount: number;
  currency: string;
  status: string;
  payment_url?: string;
  paid_at?: string | null;
  created_at: string;
  updated_at?: string;
};

type ApiEnvelope<T> = {
  code: number;
  message?: string;
  data?: T;
};

async function parseResponse<T>(response: Response) {
  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !json || json.code !== 0) {
    throw new Error(json?.message || "请求失败");
  }
  return json.data as T;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: value >= 10 ? 0 : 1,
  }).format(value);
}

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

function formatLimit(value: number, unit: string) {
  return value > 0 ? `${formatNumber(value)} ${unit}` : "不限";
}

export default function BillingAnalyticsPanel({
  onViewOrders,
  onViewPlans,
}: {
  onViewOrders: () => void;
  onViewPlans: () => void;
}) {
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [subscription, setSubscription] = useState<BillingSubscription | null>(null);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [plansData, subData, ordersData] = await Promise.all([
        fetchWithUserAutoRefresh("/api/billing/plans", { method: "GET" }).then(
          (res) => parseResponse<{ items: BillingPlan[] }>(res)
        ),
        fetchWithUserAutoRefresh("/api/billing/subscription", {
          method: "GET",
        }).then((res) => parseResponse<BillingSubscription | null>(res)),
        fetchWithUserAutoRefresh("/api/billing/orders", { method: "GET" }).then(
          (res) => parseResponse<{ items: PaymentOrder[] }>(res)
        ),
      ]);

      setPlans(Array.isArray(plansData.items) ? plansData.items : []);
      setSubscription(subData ?? null);
      setOrders(Array.isArray(ordersData.items) ? ordersData.items : []);
    } catch (err) {
      setError((err as Error)?.message || "加载订阅分析失败");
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

  const activePlan = useMemo(() => {
    if (!subscription || subscription.status !== "active") return null;
    return (
      plans.find(
        (plan) => plan.id === subscription.plan_id || plan.code === subscription.plan_code
      ) ?? null
    );
  }, [plans, subscription]);

  const planById = useMemo(() => {
    return new Map(plans.map((plan) => [plan.id, plan]));
  }, [plans]);

  const sortedOrders = useMemo(() => {
    return [...orders].sort((a, b) => {
      const left = new Date(b.created_at).getTime();
      const right = new Date(a.created_at).getTime();
      return left - right;
    });
  }, [orders]);

  const paidOrders = useMemo(
    () => orders.filter((order) => order.status === "paid"),
    [orders]
  );

  const latestPaidOrder = useMemo(() => {
    return [...paidOrders].sort((a, b) => {
      const left = new Date(b.paid_at ?? b.created_at).getTime();
      const right = new Date(a.paid_at ?? a.created_at).getTime();
      return left - right;
    })[0] ?? null;
  }, [paidOrders]);

  const currentPlan = useMemo(() => {
    if (activePlan) return activePlan;
    if (!latestPaidOrder) return null;
    if (latestPaidOrder.plan_id) {
      const byId = plans.find((plan) => plan.id === latestPaidOrder.plan_id);
      if (byId) return byId;
    }
    if (latestPaidOrder.plan_code) {
      const byCode = plans.find((plan) => plan.code === latestPaidOrder.plan_code);
      if (byCode) return byCode;
    }
    return null;
  }, [activePlan, latestPaidOrder, plans]);

  const currentPlanName =
    currentPlan?.name ?? latestPaidOrder?.plan_name ?? "未订阅";
  const hasCurrentPlan = Boolean(currentPlan || latestPaidOrder);
  const questionLimit = currentPlan?.monthly_question_limit ?? 0;
  const tokenLimit = currentPlan?.monthly_token_limit ?? 0;
  const totalPaid = paidOrders.reduce((sum, order) => sum + order.amount, 0);
  const currency = paidOrders[0]?.currency ?? currentPlan?.currency ?? "USD";
  const hasActiveSubscription = Boolean(subscription && subscription.status === "active");
  const resetText = hasActiveSubscription && subscription?.expires_at
    ? formatChinaDateTime(subscription.expires_at)
    : "当前账期结束时";

  return (
    <section className={styles.analytics} aria-label="订阅分析">
      <header className={styles.analyticsHeader}>
        <div>
          <h1 className={styles.analyticsTitle}>订阅分析</h1>
        </div>
      </header>

      {loading ? <div className={styles.state}>正在加载订阅分析…</div> : null}
      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : null}

      <div className={styles.balanceNotice}>
        <span className={styles.noticeIcon} aria-hidden="true">
          !
        </span>
        <span>
          {hasActiveSubscription && hasCurrentPlan
            ? `当前方案为 ${currentPlanName}，订阅周期将在 ${resetText} 结束。`
            : hasCurrentPlan
              ? `当前方案为 ${currentPlanName}，订阅已支付，等待订阅状态同步。`
            : "当前没有生效中的订阅方案，开通后即可查看订阅额度。"}
        </span>
        <button className={styles.noticeBtn} type="button" onClick={onViewPlans}>
          查看方案
        </button>
      </div>

      <section className={styles.analyticsSection} aria-labelledby="balance-heading">
        <h2 className={styles.analyticsSectionTitle} id="balance-heading">
          当前额度
        </h2>
        <div className={styles.balanceGrid}>
          <article className={styles.balanceCard}>
            <div className={styles.balanceLabel}>每月问答额度</div>
            <div className={styles.balanceValue}>{formatLimit(questionLimit, "次")}</div>
            <div className={styles.balanceMeta}>
              来自当前订阅方案
            </div>
          </article>

          <article className={styles.balanceCard}>
            <div className={styles.balanceLabel}>每月 Token 额度</div>
            <div className={styles.balanceValue}>
              {formatLimit(tokenLimit, "tokens")}
            </div>
            <div className={styles.balanceMeta}>
              来自当前订阅方案
            </div>
          </article>

          <article className={styles.balanceCard}>
            <div className={styles.balanceCardTop}>
              <div>
                <div className={styles.balanceLabel}>当前方案</div>
                <div className={styles.balanceValue}>{currentPlanName}</div>
              </div>
            </div>
            <div className={styles.balanceMeta}>
              {subscription
                ? `${statusLabel(subscription.status)} · ${resetText} 重置`
                : latestPaidOrder
                  ? "已支付 · 等待订阅状态同步"
                : "开通订阅后显示额度周期"}
            </div>
          </article>
        </div>
      </section>

      <section className={styles.analyticsSection} aria-labelledby="record-heading">
        <div className={styles.sectionHeader}>
          <div className={styles.titleWithInfo}>
            <h2 className={styles.analyticsSectionTitle} id="record-heading">
              订阅订单
            </h2>
            <span className={styles.infoIcon} aria-label="订单与支付记录">
              i
            </span>
          </div>
          <button className={styles.outlineBtn} type="button" onClick={onViewOrders}>
            查看订单
          </button>
        </div>

        <div className={styles.usageTable}>
          <div className={styles.usageBalance}>
            <span>累计支付</span>
            <strong>{formatMoney(totalPaid, currency)}</strong>
          </div>
          <div className={`${styles.usageTableRow} ${styles.usageTableHead}`}>
            <div>日期</div>
            <div>服务</div>
            <div>订单金额</div>
          </div>
          {sortedOrders.length > 0 ? (
            sortedOrders.map((order) => {
              const planName = order.plan_id
                ? planById.get(order.plan_id)?.name
                : undefined;
              return (
                <div className={styles.usageTableRow} key={order.order_no}>
                  <div>{formatChinaDateTime(order.paid_at ?? order.created_at)}</div>
                  <div>{planName ?? statusLabel(order.status)}</div>
                  <div>{formatMoney(order.amount, order.currency)}</div>
                </div>
              );
            })
          ) : (
            <div className={styles.usageTableEmpty}>尚未记录任何订阅订单</div>
          )}
          <div className={styles.usageTableFooter}>
            0-{sortedOrders.length} 个订单事件，共 {sortedOrders.length} 个
          </div>
        </div>
      </section>

      <section className={styles.analyticsSection} aria-labelledby="plan-heading">
        <h2 className={styles.analyticsSectionTitle} id="plan-heading">
          方案能力
        </h2>
        <div className={styles.activityGrid}>
          <article className={styles.activityCard}>
            <strong>{currentPlan?.max_team_members ?? 0}</strong>
            <span>团队成员</span>
          </article>
          <article className={styles.activityCard}>
            <strong>{currentPlan?.max_concurrency ?? 0}</strong>
            <span>并发路数</span>
          </article>
          <article className={styles.activityCard}>
            <strong>{currentPlan?.model_tier ?? "-"}</strong>
            <span>模型档位</span>
          </article>
        </div>
      </section>

      <section className={styles.analyticsSection} aria-labelledby="activity-heading">
        <h2 className={styles.analyticsSectionTitle} id="activity-heading">
          产品活动
        </h2>
        <p className={styles.activityHint}>按当前订阅和订单状态汇总</p>
        <div className={styles.activityGrid}>
          <article className={styles.activityCard}>
            <strong>{currentPlanName}</strong>
            <span>当前方案</span>
          </article>
          <article className={styles.activityCard}>
            <strong>{paidOrders.length}</strong>
            <span>已支付订单</span>
          </article>
          <article className={styles.activityCard}>
            <strong>{formatMoney(totalPaid, currency)}</strong>
            <span>累计支付</span>
          </article>
        </div>
      </section>
    </section>
  );
}
