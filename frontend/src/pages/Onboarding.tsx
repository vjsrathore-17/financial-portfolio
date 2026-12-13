import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { Field, inputClass } from "../components/Field";
import { monthStartIso, todayIso } from "../money";

type Draft = {
  title: string;
  monthly_amount: string;
  due_day: string;
  start_month: string;
  last_date: string;
  notes: string;
};

const empty: Draft = {
  title: "",
  monthly_amount: "",
  due_day: "5",
  start_month: monthStartIso(),
  last_date: todayIso(),
  notes: "",
};

export default function Onboarding() {
  const { refresh, user } = useAuth();
  const navigate = useNavigate();
  const [balance, setBalance] = useState("0");
  const [emis, setEmis] = useState<Draft[]>([{ ...empty }]);
  const [error, setError] = useState("");

  function update(index: number, patch: Partial<Draft>) {
    setEmis((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const payload = {
        starting_balance: Number(balance || 0),
        emis: emis
          .filter((row) => row.title.trim() && row.monthly_amount && row.last_date)
          .map((row) => ({
            title: row.title.trim(),
            monthly_amount: Number(row.monthly_amount),
            due_day: Number(row.due_day || 5),
            start_month: row.start_month,
            last_date: row.last_date,
            notes: row.notes,
            is_active: true,
          })),
      };
      await api.post("/api/profile/onboarding", payload);
      await refresh();
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save setup");
    }
  }

  return (
    <div className="shell py-10">
      <p className="font-display text-3xl text-forest">Khata</p>
      <h1 className="mt-4 text-4xl">Set up your books</h1>
      <p className="mt-2 max-w-xl text-muted">
        Hello {user?.name}. Add the cash you already have, then every EMI with its last installment date.
      </p>
      <form onSubmit={onSubmit} className="mt-8 space-y-6">
        <div className="card p-5">
          <Field label="Starting cash balance (₹)">
            <input className={inputClass} type="number" min="0" step="0.01" value={balance} onChange={(e) => setBalance(e.target.value)} />
          </Field>
        </div>
        <div className="space-y-4">
          {emis.map((row, index) => (
            <div key={index} className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xl">EMI {index + 1}</h2>
                {emis.length > 1 && (
                  <button type="button" className="text-sm text-rust" onClick={() => setEmis((rows) => rows.filter((_, i) => i !== index))}>
                    Remove
                  </button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Title / label">
                  <input className={inputClass} value={row.title} onChange={(e) => update(index, { title: e.target.value })} placeholder="Home loan" />
                </Field>
                <Field label="Monthly installment (₹)">
                  <input className={inputClass} type="number" min="1" value={row.monthly_amount} onChange={(e) => update(index, { monthly_amount: e.target.value })} />
                </Field>
                <Field label="Start month">
                  <input className={inputClass} type="month" value={row.start_month.slice(0, 7)} onChange={(e) => update(index, { start_month: `${e.target.value}-01` })} />
                </Field>
                <Field label="Last installment date">
                  <input className={inputClass} type="date" value={row.last_date} onChange={(e) => update(index, { last_date: e.target.value })} />
                </Field>
                <Field label="Due day">
                  <input className={inputClass} type="number" min="1" max="28" value={row.due_day} onChange={(e) => update(index, { due_day: e.target.value })} />
                </Field>
                <Field label="Notes">
                  <input className={inputClass} value={row.notes} onChange={(e) => update(index, { notes: e.target.value })} />
                </Field>
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="rounded-full border border-line px-4 py-2" onClick={() => setEmis((rows) => [...rows, { ...empty }])}>
          Add another EMI
        </button>
        {error && <p className="neg text-sm">{error}</p>}
        <button className="ml-3 rounded-full bg-forest px-6 py-2.5 text-paper">Finish setup</button>
        <p className="text-sm text-muted">You can skip EMIs for now and add them later.</p>
      </form>
    </div>
  );
}
