import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Field, inputClass } from "../components/Field";
import { inr, monthStartIso, todayIso } from "../money";
import type { Emi } from "../types";

const blank = {
  title: "",
  monthly_amount: "",
  due_day: "5",
  start_month: monthStartIso(),
  last_date: todayIso(),
  notes: "",
  is_active: true,
};

export default function EmisPage() {
  const [emis, setEmis] = useState<Emi[]>([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [askDelete, setAskDelete] = useState<Emi | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setEmis(await api.get<Emi[]>("/api/emis"));
  }

  useEffect(() => {
    void load();
  }, []);

  function payload() {
    return {
      title: form.title.trim(),
      monthly_amount: Number(form.monthly_amount),
      due_day: Number(form.due_day),
      start_month: form.start_month,
      last_date: form.last_date,
      notes: form.notes,
      is_active: form.is_active,
    };
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      if (editing) await api.put(`/api/emis/${editing}`, payload());
      else await api.post("/api/emis", payload());
      setForm(blank);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save EMI");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl">Loans</h1>
        <p className="text-muted">EMIs, remaining debt, and foreclosure live here — not in Activity.</p>
      </div>
    <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
      <form className="card space-y-3 p-5" onSubmit={onSubmit}>
        <h2 className="text-2xl">{editing ? "Edit loan" : "Add loan"}</h2>
        <Field label="Title">
          <input className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
        </Field>
        <Field label="Monthly amount (₹)">
          <input className={inputClass} type="number" min="1" step="0.01" value={form.monthly_amount} onChange={(e) => setForm({ ...form, monthly_amount: e.target.value })} required />
        </Field>
        <Field label="Start month">
          <input className={inputClass} type="month" value={form.start_month.slice(0, 7)} onChange={(e) => setForm({ ...form, start_month: `${e.target.value}-01` })} required />
        </Field>
        <Field label="Last installment date">
          <input className={inputClass} type="date" value={form.last_date} onChange={(e) => setForm({ ...form, last_date: e.target.value })} required />
        </Field>
        <Field label="Due day">
          <input className={inputClass} type="number" min="1" max="28" value={form.due_day} onChange={(e) => setForm({ ...form, due_day: e.target.value })} />
        </Field>
        <Field label="Notes">
          <input className={inputClass} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
        {error && <p className="neg text-sm">{error}</p>}
        <div className="flex gap-2">
          <button className="rounded-full bg-forest px-4 py-2 text-paper">Save</button>
          {editing && (
            <button type="button" className="rounded-full border border-line px-4 py-2" onClick={() => { setEditing(null); setForm(blank); }}>
              Cancel
            </button>
          )}
        </div>
      </form>
      <div className="space-y-3">
        {emis.length === 0 && <p className="text-muted">No EMIs yet. Add the installment amount and the last date.</p>}
        {emis.map((emi) => (
          <article key={emi.id} className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl">{emi.title}</h2>
                <p className="text-sm text-muted">
                  {inr(emi.monthly_amount)} / month · {emi.months_left} unpaid
                  {emi.status === "foreclosed" ? " · foreclosed" : ""}
                </p>
              </div>
              <p className="font-display text-2xl neg">{inr(emi.remaining_debt)}</p>
            </div>
            <p className="mt-2 text-sm text-muted">
              Due on day {emi.due_day} · last date {emi.last_date}
              {emi.notes ? ` · ${emi.notes}` : ""}
            </p>
            <div className="mt-3 flex gap-3 text-sm">
              <Link className="text-forest" to={`/emis/${emi.id}`}>
                Open installments
              </Link>
              {emi.status !== "foreclosed" && (
                <button
                  className="text-forest"
                  onClick={() => {
                    setEditing(emi.id);
                    setForm({
                      title: emi.title,
                      monthly_amount: String(emi.monthly_amount),
                      due_day: String(emi.due_day),
                      start_month: emi.start_month,
                      last_date: emi.last_date,
                      notes: emi.notes,
                      is_active: emi.is_active,
                    });
                  }}
                >
                  Edit
                </button>
              )}
              <button className="text-rust" onClick={() => setAskDelete(emi)}>
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>
      <ConfirmDialog
        open={Boolean(askDelete)}
        title={`Delete ${askDelete?.title ?? "loan"}?`}
        confirmLabel="Delete loan"
        busy={busy}
        onCancel={() => setAskDelete(null)}
        onConfirm={async () => {
          if (!askDelete) return;
          setBusy(true);
          try {
            await api.delete(`/api/emis/${askDelete.id}`);
            setAskDelete(null);
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not delete");
          } finally {
            setBusy(false);
          }
        }}
      >
        This removes the loan and every installment, including paid history.
      </ConfirmDialog>
    </div>
    </div>
  );
}
