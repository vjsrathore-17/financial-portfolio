import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { PaidTag } from "../components/Tag";
import { dueRowClass, inr, monthLong, num, parseIsoDate, signedInr, todayIso } from "../money";
import type { Dashboard as DashboardType, MonthItem, Reminder } from "../types";

function reminderTo(item: Reminder) {
  if (item.source === "emi") return "/emis";
  if (item.source === "lent") return "/transactions?type=lent";
  if (item.source === "borrowed") return "/transactions?type=borrowed";
  return "/transactions?type=due";
}

function formatDue(value: string) {
  const dueDay = parseIsoDate(value);
  const today = parseIsoDate(todayIso());
  const label = dueDay.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  if (dueDay < today) return `Overdue · ${label}`;
  if (dueDay.getTime() === today.getTime()) return "Today";
  return label;
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardType | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const now = new Date();

  useEffect(() => {
    void api.get<DashboardType>("/api/summary/dashboard").then(setData);
  }, []);

  if (!data) return <p className="text-muted">Gathering totals…</p>;
  const monthCash = num(data.cash_this_month);
  const debt = num(data.remaining_debt);
  const items = data.cash_month_items || [];
  const monthIn = num(data.cash_month_in);
  const monthOut = num(data.cash_month_out);

  function openCash() {
    dialog.current?.showModal();
  }

  function closeCash() {
    dialog.current?.close();
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Home</h1>
        <p className="text-muted">{monthLong(now.getMonth() + 1)} snapshot</p>
      </div>
      <section className="grid gap-4 md:grid-cols-3">
        <button type="button" className="card p-5 text-left" onClick={openCash}>
          <p className="text-sm text-muted">Balance</p>
          <p className={`mt-2 font-display text-3xl ${num(data.account_balance) >= 0 ? "pos" : "neg"}`}>
            {signedInr(data.account_balance)}
          </p>
          <p className="mt-2 text-sm text-muted">
            Opening {inr(data.starting_balance)} · this month {signedInr(monthCash)} · tap for in/out
          </p>
        </button>
        <Stat
          label="Overall debt"
          value={inr(debt)}
          tone={debt > 0 ? "neg" : "pos"}
          hint={`EMI ${inr(data.emi_debt)} · Expenses ${inr(data.expense_debt)} · Borrowed ${inr(data.borrowed_debt)}`}
        />
        <Stat
          label="To receive"
          value={inr(data.receivable)}
          tone={num(data.receivable) > 0 ? "pos" : ""}
          hint="Money you lent that is still due"
        />
      </section>

      <dialog
        ref={dialog}
        className="cash-dialog"
        onClick={(event) => {
          if (event.target === dialog.current) closeCash();
        }}
      >
        <div className="cash-dialog-panel" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-start justify-between gap-3 px-6 py-5">
            <div>
              <h2 className="text-2xl">{monthLong(now.getMonth() + 1)} cash</h2>
              <p className="text-sm text-muted">Same inflow and outflow that move Balance this month</p>
            </div>
            <button type="button" className="text-sm text-muted" onClick={closeCash}>
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 px-6 pb-4">
            <div className="rounded-xl border border-line px-4 py-3">
              <p className="text-sm text-muted">Inflow</p>
              <p className="font-display text-2xl pos">{inr(monthIn)}</p>
            </div>
            <div className="rounded-xl border border-line px-4 py-3">
              <p className="text-sm text-muted">Outflow</p>
              <p className="font-display text-2xl neg">{inr(monthOut)}</p>
            </div>
          </div>
          <p className="px-6 pb-3 text-sm text-muted">Net {signedInr(monthIn - monthOut)}</p>
          <div className="min-h-0 flex-1 divide-y divide-line overflow-y-auto border-t border-line">
            {items.length === 0 && <p className="px-6 py-4 text-muted">No cash movement this month yet.</p>}
            {items.map((item: MonthItem) => {
              const inflow = item.flow === "income" || item.flow === "profit";
              return (
                <div key={`${item.source}-${item.id}`} className="flex items-center justify-between gap-3 px-6 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{item.title}</p>
                      <PaidTag>{inflow ? "Received" : "Paid"}</PaidTag>
                    </div>
                    <p className="text-sm text-muted">{item.occurred_on || ""}</p>
                  </div>
                  <p className={inflow ? "pos" : "neg"}>
                    {inflow ? "+" : "−"}
                    {inr(item.amount)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </dialog>

      <section className="card divide-y divide-line">
        <div className="flex items-center justify-between px-5 py-3">
          <div>
            <h2 className="text-xl">Upcoming</h2>
            <p className="text-sm text-muted">Dues to pay and money to collect in the next 60 days</p>
          </div>
        </div>
        {(data.reminders || []).length === 0 && (
          <p className="px-5 py-4 text-muted">Nothing due right now.</p>
        )}
        {(data.reminders || []).map((item: Reminder) => (
          <Link key={item.id} to={reminderTo(item)} className={`flex items-center justify-between gap-3 px-5 py-3 ${dueRowClass(item.due_date, "due", item.direction === "pay")}`}>
            <div>
              <p className="font-medium">{item.title}</p>
              <p className="text-sm text-muted">
                {item.direction === "receive" ? "Receive" : "Pay"} · {formatDue(item.due_date)}
              </p>
            </div>
            <p className={item.direction === "receive" ? "pos" : "neg"}>{inr(item.amount)}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: string; tone: string; hint: string }) {
  return (
    <article className="card p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-2 font-display text-3xl ${tone}`}>{value}</p>
      <p className="mt-2 text-sm text-muted">{hint}</p>
    </article>
  );
}
