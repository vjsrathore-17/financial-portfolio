import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Field, inputClass } from "../components/Field";
import { MonthStepper, thisMonth, ymKey, type YearMonth } from "../components/MonthStepper";
import { PaidTag } from "../components/Tag";
import { dueRowClass, inr, todayIso } from "../money";
import type { LedgerEntry, Tx } from "../types";

function cashDate(tx: Tx, entry: LedgerEntry) {
  if (entry.status === "paid" && entry.paid_on) return entry.paid_on;
  if (tx.flow === "lent" || tx.flow === "borrowed") return entry.due_date;
  return entry.occurred_on;
}

function lineNote(tx: Tx, entry: LedgerEntry) {
  const lent = tx.flow === "lent";
  const inflow = tx.flow === "income" || tx.flow === "profit";
  if (lent) {
    if (entry.status === "paid" && entry.paid_on) return `Lent ${entry.occurred_on} · received ${entry.paid_on}`;
    return `Lent ${entry.occurred_on} · receive by ${entry.due_date} · due`;
  }
  if (tx.flow === "borrowed") {
    if (entry.status === "paid" && entry.paid_on) return `Borrowed ${entry.occurred_on} · repaid ${entry.paid_on}`;
    return `Borrowed ${entry.occurred_on} · repay by ${entry.due_date} · due`;
  }
  if (entry.status === "paid" && entry.paid_on) {
    if (tx.kind === "recurring") return `For ${entry.occurred_on} · paid ${entry.paid_on}`;
    return entry.paid_on;
  }
  return inflow ? `Credit ${entry.occurred_on}` : `Due ${entry.occurred_on}`;
}

const PAGE_SIZE = 20;

type ActivityRow = { tx: Tx; entry: LedgerEntry };
type ActivityTab = "recent" | "due" | "lent" | "borrowed" | "recurring";

function isInflow(tx: Tx) {
  return tx.flow === "income" || tx.flow === "profit";
}

function flattenEntries(rows: Tx[]) {
  const paidCover = new Set<string>();
  for (const tx of rows) {
    for (const entry of tx.entries || []) {
      if (entry.status !== "paid") continue;
      paidCover.add(`${tx.id}:${entry.occurred_on.slice(0, 7)}`);
    }
  }
  return rows.flatMap((tx) =>
    (tx.entries || [])
      .filter((entry) => {
        if (entry.status !== "due") return true;
        return !paidCover.has(`${tx.id}:${entry.occurred_on.slice(0, 7)}`);
      })
      .map((entry) => ({ tx, entry })),
  );
}

function inMonth(iso: string, period: YearMonth) {
  return iso.slice(0, 7) === ymKey(period);
}

function recentRows(list: ActivityRow[], period: YearMonth) {
  return list
    .filter(({ tx, entry }) => {
      if (!(isInflow(tx) || tx.flow === "expense")) return false;
      return inMonth(cashDate(tx, entry), period);
    })
    .sort((a, b) => cashDate(b.tx, b.entry).localeCompare(cashDate(a.tx, a.entry)));
}

function payDate(tx: Tx, entry: LedgerEntry) {
  return tx.flow === "borrowed" ? entry.due_date : entry.occurred_on;
}

function dueRows(list: ActivityRow[], period: YearMonth) {
  return list
    .filter(({ tx, entry }) => {
      if (entry.status !== "due" || tx.flow === "lent") return false;
      if (!(tx.kind === "recurring" || tx.flow === "expense" || tx.flow === "borrowed")) return false;
      return inMonth(payDate(tx, entry), period);
    })
    .sort((a, b) => payDate(a.tx, a.entry).localeCompare(payDate(b.tx, b.entry)));
}

function lentCollect(list: ActivityRow[], period: YearMonth) {
  const today = todayIso();
  const current = ymKey(period) === today.slice(0, 7);
  return list
    .filter(({ tx, entry }) => {
      if (tx.flow !== "lent" || entry.status !== "due") return false;
      if (inMonth(entry.due_date, period)) return true;
      return current && entry.due_date < today;
    })
    .sort((a, b) => a.entry.due_date.localeCompare(b.entry.due_date));
}

function lentGiven(list: ActivityRow[], period: YearMonth) {
  return list
    .filter(({ tx, entry }) => tx.flow === "lent" && inMonth(entry.occurred_on, period))
    .sort((a, b) => b.entry.occurred_on.localeCompare(a.entry.occurred_on));
}

function borrowedRepay(list: ActivityRow[], period: YearMonth) {
  const today = todayIso();
  const current = ymKey(period) === today.slice(0, 7);
  return list
    .filter(({ tx, entry }) => {
      if (tx.flow !== "borrowed" || entry.status !== "due") return false;
      if (inMonth(entry.due_date, period)) return true;
      return current && entry.due_date < today;
    })
    .sort((a, b) => a.entry.due_date.localeCompare(b.entry.due_date));
}

function borrowedReceived(list: ActivityRow[], period: YearMonth) {
  return list
    .filter(({ tx, entry }) => tx.flow === "borrowed" && inMonth(entry.occurred_on, period))
    .sort((a, b) => b.entry.occurred_on.localeCompare(a.entry.occurred_on));
}

function tabFromParam(value: string | null): ActivityTab {
  if (value === "due" || value === "lent" || value === "borrowed" || value === "recurring") return value;
  return "recent";
}

const blank = {
  title: "",
  amount: "",
  flow: "expense",
  kind: "one_time",
  occurred_on: todayIso(),
  end_date: "",
  day_of_month: "1",
  due_date: todayIso(),
  notes: "",
  emi_id: "",
};

export default function TransactionsPage() {
  const [params, setParams] = useSearchParams();
  const tab = tabFromParam(params.get("type"));
  const [rows, setRows] = useState<Tx[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(blank);
  const [page, setPage] = useState(1);
  const [recentPeriod, setRecentPeriod] = useState(thisMonth);
  const [duePeriod, setDuePeriod] = useState(thisMonth);
  const [lentPeriod, setLentPeriod] = useState(thisMonth);
  const [borrowedPeriod, setBorrowedPeriod] = useState(thisMonth);
  const datedFlow = form.flow === "lent" || form.flow === "borrowed";
  const period = { due: duePeriod, lent: lentPeriod, borrowed: borrowedPeriod, recent: recentPeriod, recurring: recentPeriod }[tab];
  const setPeriod = { due: setDuePeriod, lent: setLentPeriod, borrowed: setBorrowedPeriod, recent: setRecentPeriod, recurring: setRecentPeriod }[tab];

  async function load() {
    setRows(await api.get<Tx[]>("/api/transactions"));
  }

  useEffect(() => {
    void load();
  }, []);

  const allRows = useMemo(() => flattenEntries(rows), [rows]);
  const recent = useMemo(() => recentRows(allRows, recentPeriod), [allRows, recentPeriod]);
  const dues = useMemo(() => dueRows(allRows, duePeriod), [allRows, duePeriod]);
  const collect = useMemo(() => lentCollect(allRows, lentPeriod), [allRows, lentPeriod]);
  const given = useMemo(() => lentGiven(allRows, lentPeriod), [allRows, lentPeriod]);
  const repay = useMemo(() => borrowedRepay(allRows, borrowedPeriod), [allRows, borrowedPeriod]);
  const received = useMemo(() => borrowedReceived(allRows, borrowedPeriod), [allRows, borrowedPeriod]);
  const pagedList = tab === "due" ? dues : recent;

  const pages = Math.max(1, Math.ceil(pagedList.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = pagedList.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [tab, recentPeriod, duePeriod]);

  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);

  function payload() {
    const dated = form.flow === "lent" || form.flow === "borrowed";
    return {
      title: form.title.trim(),
      amount: Number(form.amount),
      flow: form.flow,
      kind: dated || form.kind === "emi" ? "one_time" : form.kind,
      occurred_on: form.occurred_on,
      end_date: !dated && form.kind === "recurring" && form.end_date ? form.end_date : null,
      day_of_month: Number(form.day_of_month || 1),
      due_date: dated ? form.due_date : null,
      notes: form.notes,
      emi_id: null,
    };
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      if (editing) await api.put(`/api/transactions/${editing}`, payload());
      else await api.post("/api/transactions", payload());
      setEditing(null);
      setForm(blank);
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  }

  async function patchEntry(tx: Tx, entry: LedgerEntry, body: Record<string, unknown>) {
    setError("");
    try {
      await api.patch(`/api/transactions/${tx.id}/entries/${entry.id}`, body);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update");
    }
  }

  function openEdit(tx: Tx) {
    setEditing(tx.id);
    setForm({
      title: tx.title,
      amount: String(tx.amount),
      flow: tx.flow,
      kind: tx.kind === "recurring" ? "recurring" : "one_time",
      occurred_on: tx.occurred_on,
      end_date: tx.end_date || "",
      day_of_month: String(tx.day_of_month),
      due_date: tx.due_date || todayIso(),
      notes: tx.notes,
      emi_id: tx.emi_id || "",
    });
    setShowForm(true);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl">Activity</h1>
          <p className="text-muted">
            {tab === "recent" && "Spends and income in this month, newest first."}
            {tab === "due" && "Unpaid spends and borrowed repayments due in this month. Step months to see further out."}
            {tab === "lent" && "Collect by this month, and money you lent this month."}
            {tab === "borrowed" && "Repay by this month, and money you borrowed this month."}
            {tab === "recurring" && "Each monthly series once — change rent, stop upcoming months, or delete."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab !== "recurring" && <MonthStepper value={period} onChange={setPeriod} />}
          <button
            className="rounded-full bg-forest px-4 py-2 text-paper"
            onClick={() => {
              setEditing(null);
              setForm(tab === "recurring" ? { ...blank, kind: "recurring" } : blank);
              setShowForm((open) => !open);
            }}
          >
            {showForm ? "Close" : "Add"}
          </button>
        </div>
      </div>

      <div className="flex gap-2" role="tablist" aria-label="Activity views">
        {(
          [
            ["recent", "Recent"],
            ["due", "Due"],
            ["lent", "Lent"],
            ["borrowed", "Borrowed"],
            ["recurring", "Recurring"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rounded-full px-3 py-1.5 text-sm ${tab === id ? "bg-forest text-paper" : "border border-line"}`}
            onClick={() => setParams(id === "recent" ? {} : { type: id })}
          >
            {label}
          </button>
        ))}
      </div>

      {showForm && (
        <form className="card grid gap-3 p-5 md:grid-cols-2" onSubmit={onSubmit}>
          <h2 className="md:col-span-2 text-2xl">{editing ? "Edit series" : "New activity"}</h2>
          <Field label="Title">
            <input className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </Field>
          <Field label="Amount (₹)">
            <input className={inputClass} type="number" min="1" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          </Field>
          <Field label="Type">
            <select
              className={inputClass}
              value={form.flow}
              onChange={(e) => setForm({ ...form, flow: e.target.value, kind: form.kind === "emi" ? "one_time" : form.kind })}
            >
              <option value="expense">Spend</option>
              <option value="income">Income</option>
              <option value="profit">Profit</option>
              <option value="lent">Lent to someone</option>
              <option value="borrowed">Borrowed from someone</option>
            </select>
          </Field>
          {!datedFlow && (
            <Field label="Cadence">
              <select className={inputClass} value={form.kind === "recurring" ? "recurring" : "one_time"} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                <option value="one_time">One time</option>
                <option value="recurring">Every month</option>
              </select>
            </Field>
          )}
          <Field label={datedFlow ? (form.flow === "borrowed" ? "Borrowed on" : "Lent on") : form.kind === "recurring" ? "Starts on" : "Date"}>
            <input
              className={inputClass}
              type="date"
              value={form.occurred_on}
              onChange={(e) => {
                const occurred_on = e.target.value;
                const day = Math.min(28, Math.max(1, Number(occurred_on.slice(8, 10) || 1)));
                setForm({
                  ...form,
                  occurred_on,
                  day_of_month: String(day),
                  due_date: form.due_date < occurred_on ? occurred_on : form.due_date,
                });
              }}
              required
            />
          </Field>
          {!datedFlow && form.kind === "recurring" && (
              <Field label="Last month (leave empty if ongoing)">
              <input className={inputClass} type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </Field>
          )}
          {form.flow === "lent" && (
            <Field label="Receive by">
              <input className={inputClass} type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} required />
            </Field>
          )}
          {form.flow === "borrowed" && (
            <Field label="Repay by">
              <input className={inputClass} type="date" min={form.occurred_on} value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} required />
            </Field>
          )}
          <Field label="Notes">
            <input className={inputClass} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          {error && <p className="neg text-sm md:col-span-2">{error}</p>}
          <div className="flex gap-2 md:col-span-2">
            <button className="rounded-full bg-forest px-4 py-2 text-paper">Save</button>
            <button type="button" className="rounded-full border border-line px-4 py-2" onClick={() => { setShowForm(false); setEditing(null); }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && !showForm && <p className="neg text-sm">{error}</p>}

      {tab !== "lent" && tab !== "borrowed" && tab !== "recurring" && (
        <>
          <ActivityList
            items={visible}
            empty={
              tab === "due"
                ? "Nothing due this month. Step forward for later dues."
                : "No spends or income this month."
            }
            dateFor={(tx, entry) => cashDate(tx, entry)}
            onPatch={patchEntry}
            onEdit={openEdit}
            onReload={load}
            setError={setError}
          />
          {pagedList.length > PAGE_SIZE && (
            <Pager
              page={currentPage}
              pages={pages}
              olderOnNext={tab === "recent"}
              onPage={setPage}
            />
          )}
        </>
      )}
      {tab === "borrowed" && (
        <div className="space-y-5">
          <section className="space-y-2">
            <h2 className="text-xl">To repay</h2>
            <ActivityList
              items={repay}
              empty="Nothing to repay this month."
              dateFor={(_tx, entry) => entry.due_date}
              onPatch={patchEntry}
              onEdit={openEdit}
              onReload={load}
              setError={setError}
            />
          </section>
          <section className="space-y-2">
            <h2 className="text-xl">Received</h2>
            <ActivityList
              items={received}
              receipt
              empty="You did not borrow money this month."
              dateFor={(_tx, entry) => entry.occurred_on}
              onPatch={patchEntry}
              onEdit={openEdit}
              onReload={load}
              setError={setError}
            />
          </section>
        </div>
      )}
      {tab === "recurring" && (
        <SeriesList
          rows={rows.filter((tx) => tx.kind === "recurring")}
          onEdit={openEdit}
          onReload={load}
          setError={setError}
        />
      )}
      {tab === "lent" && (
        <div className="space-y-5">
          <section className="space-y-2">
            <h2 className="text-xl">To collect</h2>
            <ActivityList
              items={collect}
              empty="Nothing to collect this month."
              dateFor={(_tx, entry) => entry.due_date}
              onPatch={patchEntry}
              onEdit={openEdit}
              onReload={load}
              setError={setError}
            />
          </section>
          <section className="space-y-2">
            <h2 className="text-xl">Given</h2>
            <ActivityList
              items={given}
              empty="You did not lend money this month."
              dateFor={(_tx, entry) => entry.occurred_on}
              onPatch={patchEntry}
              onEdit={openEdit}
              onReload={load}
              setError={setError}
            />
          </section>
        </div>
      )}
    </div>
  );
}

function seriesBody(tx: Tx, endDate: string | null) {
  return {
    title: tx.title,
    amount: Number(tx.amount),
    flow: tx.flow,
    kind: "recurring" as const,
    occurred_on: tx.occurred_on,
    end_date: endDate,
    day_of_month: tx.day_of_month,
    due_date: tx.due_date,
    notes: tx.notes,
    emi_id: tx.emi_id,
  };
}

function SeriesList({
  rows,
  onEdit,
  onReload,
  setError,
}: {
  rows: Tx[];
  onEdit: (tx: Tx) => void;
  onReload: () => Promise<void>;
  setError: (value: string) => void;
}) {
  const series = [...rows].sort((a, b) => a.title.localeCompare(b.title));
  const [ask, setAsk] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    run: () => Promise<void>;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="card overflow-hidden">
      {series.length === 0 && <p className="p-5 text-muted">No monthly series yet. Add one with cadence Every month.</p>}
      {series.map((tx) => {
        const inflow = isInflow(tx);
        const ended = Boolean(tx.end_date);
        return (
          <div key={tx.id} className="flex flex-wrap items-center gap-3 border-b border-line/80 px-4 py-3 last:border-b-0">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{tx.title}</p>
              <p className="text-sm text-muted">
                Every month from {tx.occurred_on}
                {tx.end_date ? ` · ends ${tx.end_date}` : " · open"}
              </p>
            </div>
            <p className={`font-display text-xl ${inflow ? "pos" : "neg"}`}>
              {inflow ? "+" : "−"}
              {inr(tx.amount)}
            </p>
            <div className="flex gap-3 text-sm">
              <button className="text-forest" onClick={() => onEdit(tx)}>
                Edit
              </button>
              {!ended && (
                <button
                  className="text-muted"
                  onClick={() =>
                    setAsk({
                      title: `Stop ${tx.title}?`,
                      body: "Paid months stay. Unpaid months after today are removed.",
                      confirmLabel: "Stop",
                      run: async () => {
                        await api.put(`/api/transactions/${tx.id}`, seriesBody(tx, todayIso()));
                        await onReload();
                      },
                    })
                  }
                >
                  Stop
                </button>
              )}
              <button
                className="text-rust"
                onClick={() =>
                  setAsk({
                    title: `Delete upcoming ${tx.title}?`,
                    body: "Paid months stay. Only unpaid months are removed.",
                    confirmLabel: "Delete upcoming",
                    run: async () => {
                      await api.delete(`/api/transactions/${tx.id}`);
                      await onReload();
                    },
                  })
                }
              >
                Delete
              </button>
            </div>
          </div>
        );
      })}
      <ConfirmDialog
        open={Boolean(ask)}
        title={ask?.title ?? ""}
        confirmLabel={ask?.confirmLabel}
        danger={ask?.confirmLabel !== "Stop"}
        busy={busy}
        onCancel={() => setAsk(null)}
        onConfirm={async () => {
          if (!ask) return;
          setBusy(true);
          try {
            await ask.run();
            setAsk(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not update");
          } finally {
            setBusy(false);
          }
        }}
      >
        {ask?.body}
      </ConfirmDialog>
    </div>
  );
}

function ActivityList({
  items,
  empty,
  dateFor,
  onPatch,
  onEdit,
  onReload,
  setError,
  receipt = false,
}: {
  receipt?: boolean;
  items: ActivityRow[];
  empty: string;
  dateFor: (tx: Tx, entry: LedgerEntry) => string;
  onPatch: (tx: Tx, entry: LedgerEntry, body: Record<string, unknown>) => Promise<void>;
  onEdit: (tx: Tx) => void;
  onReload: () => Promise<void>;
  setError: (value: string) => void;
}) {
  const [ask, setAsk] = useState<Tx | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="card overflow-hidden">
      {items.length === 0 && <p className="p-5 text-muted">{empty}</p>}
      {items.map(({ tx, entry }, index) => {
        const inflow = isInflow(tx);
        const lent = tx.flow === "lent";
        const borrowed = tx.flow === "borrowed";
        const incoming = inflow || (borrowed && receipt);
        const dueOn = lent || borrowed ? entry.due_date : entry.occurred_on;
        const year = dateFor(tx, entry).slice(0, 4);
        const prevYear = index > 0 ? dateFor(items[index - 1].tx, items[index - 1].entry).slice(0, 4) : "";
        return (
          <div key={entry.id}>
            {year !== prevYear && <p className="bg-paper px-4 py-2 text-sm font-medium text-muted">{year}</p>}
            <div className={`flex flex-wrap items-center gap-3 border-b border-line/80 px-4 py-3 last:border-b-0 ${dueRowClass(dueOn, entry.status, !inflow)}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{tx.title}</p>
                  {receipt && borrowed ? (
                    <PaidTag>Received</PaidTag>
                  ) : (
                    entry.status === "paid" && <PaidTag>{inflow || lent ? "Received" : borrowed ? "Repaid" : "Paid"}</PaidTag>
                  )}
                </div>
                <p className="text-sm text-muted">{lineNote(tx, entry)}</p>
              </div>
              <p className={`font-display text-xl ${incoming || lent ? "pos" : "neg"}`}>
                {incoming || (lent && entry.status === "paid") ? "+" : lent ? "" : "−"}
                {inr(entry.amount)}
              </p>
              <div className="flex gap-3 text-sm">
                {!(receipt && borrowed) && (
                  <button className="text-forest" onClick={() => void onPatch(tx, entry, { status: entry.status === "paid" ? "due" : "paid" })}>
                    {entry.status === "paid" ? "Undo" : inflow || lent ? "Received" : "Paid"}
                  </button>
                )}
                <button className="text-muted" onClick={() => onEdit(tx)}>
                  Edit
                </button>
                <button className="text-rust" onClick={() => setAsk(tx)}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        );
      })}
      <ConfirmDialog
        open={Boolean(ask)}
        title={ask?.kind === "recurring" ? `Delete upcoming ${ask.title}?` : `Delete ${ask?.title ?? ""}?`}
        confirmLabel={ask?.kind === "recurring" ? "Delete upcoming" : "Delete"}
        busy={busy}
        onCancel={() => setAsk(null)}
        onConfirm={async () => {
          if (!ask) return;
          setBusy(true);
          try {
            await api.delete(`/api/transactions/${ask.id}`);
            setAsk(null);
            await onReload();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not delete");
          } finally {
            setBusy(false);
          }
        }}
      >
        {ask?.kind === "recurring" ? "Paid months stay. Only unpaid months are removed." : "This activity will be removed."}
      </ConfirmDialog>
    </div>
  );
}

function Pager({
  page,
  pages,
  olderOnNext,
  onPage,
}: {
  page: number;
  pages: number;
  olderOnNext?: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <div className="flex justify-end">
      <div className="year-stepper" role="navigation" aria-label="Activity pages">
        <button
          type="button"
          className="year-stepper-btn"
          aria-label={olderOnNext ? "Newer" : "Previous page"}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <PageChevron dir="left" />
        </button>
        <span className="year-stepper-status">
          {page} / {pages}
        </span>
        <button
          type="button"
          className="year-stepper-btn"
          aria-label={olderOnNext ? "Older" : "Next page"}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <PageChevron dir="right" />
        </button>
      </div>
    </div>
  );
}

function PageChevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      {dir === "left" ? (
        <path d="M12.4 4.6 7 10l5.4 5.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M7.6 4.6 13 10l-5.4 5.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}
