import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { PaidTag } from "../components/Tag";
import { dueRowClass, inr, monthLong, num, remainingAmount, remainingTone, signedInr } from "../money";
import type { MonthItem, MonthSummary } from "../types";

function isOutflow(item: MonthItem) {
  return item.flow !== "income" && item.flow !== "profit";
}

export default function MonthPage() {
  const { year, month } = useParams();
  const y = Number(year);
  const m = Number(month);
  const [data, setData] = useState<MonthSummary | null>(null);

  useEffect(() => {
    void api.get<MonthSummary>(`/api/summary/month?year=${y}&month=${m}`).then(setData);
  }, [y, m]);

  if (!data) return <p className="text-muted">Loading month…</p>;

  const remaining = remainingAmount(data.remaining_due, data.inflow, data.paid_out);
  const stillToPay = data.items.filter((item) => isOutflow(item) && item.status !== "paid");
  const stillToReceive = data.items.filter((item) => !isOutflow(item) && item.status !== "paid");
  const cleared = data.items.filter((item) => item.status === "paid");

  return (
    <div className="space-y-6">
      <Link to={`/calendar?year=${y}`} className="text-sm text-forest">
        ← {y} calendar
      </Link>
      <h1 className="text-4xl">
        {monthLong(m)} {y}
      </h1>
      <div className="grid gap-4 md:grid-cols-3">
        <Mini label="Brought forward" value={inr(data.opening_balance)} />
        <Mini label="Remaining" value={signedInr(remaining)} className={remainingTone(remaining)} />
        <Mini label="Closing cash" value={inr(data.closing_balance)} className={num(data.closing_balance) >= 0 ? "pos" : "neg"} />
      </div>
      <div className="card grid grid-cols-3 divide-x divide-line">
        <QuietStat label="Spend" value={inr(data.outflow)} tone="neg" />
        <QuietStat label="Paid" value={inr(data.paid_out)} />
        <QuietStat label="Inflow" value={inr(data.inflow)} tone="pos" />
      </div>
      {data.items.length === 0 ? (
        <div className="card p-5 text-muted">No movement this month.</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          {(stillToPay.length > 0 || stillToReceive.length > 0) && (
            <div className="space-y-4">
              {stillToPay.length > 0 && (
                <Section title="Still to pay">
                  {stillToPay.map((item, index) => (
                    <ItemRow key={`${item.source}-${item.id}-${index}`} item={item} />
                  ))}
                </Section>
              )}
              {stillToReceive.length > 0 && (
                <Section title="Still to receive">
                  {stillToReceive.map((item, index) => (
                    <ItemRow key={`${item.source}-${item.id}-${index}`} item={item} />
                  ))}
                </Section>
              )}
            </div>
          )}
          {cleared.length > 0 && (
            <Section title="Cleared">
              {cleared.map((item, index) => (
                <ItemRow key={`${item.source}-${item.id}-${index}`} item={item} />
              ))}
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card divide-y divide-line">
      <p className="px-5 pt-4 pb-1 text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <div className="divide-y divide-line">{children}</div>
    </div>
  );
}

function ItemRow({ item }: { item: MonthItem }) {
  const outflow = isOutflow(item);
  const paid = item.status === "paid";
  const amountClass = outflow ? (paid ? "text-muted" : "neg") : "pos";

  return (
    <div className={`flex items-center justify-between gap-3 px-5 py-3 ${dueRowClass(item.occurred_on, item.status, outflow)}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{item.title}</p>
          {paid && <PaidTag>{outflow ? "Paid" : "Received"}</PaidTag>}
        </div>
        <p className="text-sm text-muted">
          {item.source === "emi" ? "Loan" : item.kind === "lent" ? "Lent" : item.kind === "borrowed" ? (outflow ? "Repayment" : "Borrowed") : item.flow}
          {item.occurred_on ? ` · ${item.occurred_on}` : ""}
        </p>
      </div>
      <p className={amountClass}>
        {outflow ? "−" : "+"}
        {inr(item.amount)}
      </p>
    </div>
  );
}

function Mini({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <article className="card p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-1 font-display text-2xl ${className}`}>{value}</p>
    </article>
  );
}

function QuietStat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="px-5 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-0.5 text-sm ${tone}`}>{value}</p>
    </div>
  );
}
