"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWithUserAutoRefresh } from "@/lib/clientAuth";
import { formatChinaDateTime } from "@/lib/datetime";
import styles from "../subscribe/page.module.css";

type PaymentOrder = {
  id?: string;
  plan_id?: string;
  order_no: string;
  provider?: string;
  amount?: number;
  currency?: string;
  status?: string;
  payment_url?: string;
  created_at?: string;
};

type ApiEnvelope<T> = {
  code: number;
  message?: string;
  data?: T;
};

function formatMoney(amount: number, currency: string) {
  if (!Number.isFinite(amount)) return "-";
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
    pending: "待支付",
    paid: "已支付",
    failed: "失败",
    canceled: "已取消",
    refunded: "已退款",
  };
  return labels[status] ?? status;
}

async function parseResponse<T>(response: Response) {
  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !json || json.code !== 0) {
    throw new Error(json?.message || "请求失败");
  }
  return json.data as T;
}

export default function BillingOrdersPanel() {
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancelingOrderNo, setCancelingOrderNo] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetchWithUserAutoRefresh("/api/billing/orders", {
        method: "GET",
      });
      const data = await parseResponse<{ items: PaymentOrder[] }>(response);
      setOrders(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError((err as Error)?.message || "加载订单失败");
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

  const cancelOrder = async (orderNo: string) => {
    if (!orderNo || cancelingOrderNo) return;
    setCancelingOrderNo(orderNo);
    setError("");
    try {
      const response = await fetchWithUserAutoRefresh(
        `/api/billing/orders/${encodeURIComponent(orderNo)}/cancel`,
        { method: "POST" }
      );
      await parseResponse<unknown>(response);
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "取消订单失败");
    } finally {
      setCancelingOrderNo("");
    }
  };

  return (
    <section aria-label="订单记录">
      <div className={styles.sectionHeader}>
        <div className={styles.sectionTitle}>订单记录</div>
        <button className={styles.textBtn} type="button" onClick={() => void refresh()}>
          刷新
        </button>
      </div>

      {loading ? <div className={styles.state}>正在加载订单…</div> : null}
      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : null}

      <div className={styles.orderTable}>
        <div className={`${styles.orderTableRow} ${styles.orderTableHead}`}>
          <div>订单号</div>
          <div>渠道</div>
          <div>金额</div>
          <div>状态</div>
          <div>创建时间</div>
          <div>操作</div>
        </div>
        {orders.length > 0 ? (
          orders.map((order) => {
            const orderNo = order.order_no || order.id || "-";
            const canCancel = order.status === "pending" && orderNo !== "-";
            const canceling = cancelingOrderNo === orderNo;
            return (
              <div className={styles.orderTableRow} key={orderNo}>
                <div className={`${styles.mono} ${styles.ellipsis}`}>
                  {orderNo}
                </div>
                <div>{order.provider || "-"}</div>
                <div>{formatMoney(order.amount ?? Number.NaN, order.currency || "USD")}</div>
                <div>
                  <span className={styles.statusPill}>{statusLabel(order.status || "-")}</span>
                </div>
                <div>{formatChinaDateTime(order.created_at) || "-"}</div>
                <div>
                  {canCancel ? (
                    <button
                      className={`${styles.textBtn} ${styles.dangerBtn}`}
                      type="button"
                      disabled={canceling}
                      onClick={() => void cancelOrder(orderNo)}
                    >
                      {canceling ? "取消中…" : "取消订单"}
                    </button>
                  ) : (
                    "-"
                  )}
                </div>
              </div>
            );
          })
        ) : !loading ? (
          <div className={styles.orderTableEmpty}>暂无订单记录。</div>
        ) : null}
      </div>
    </section>
  );
}
