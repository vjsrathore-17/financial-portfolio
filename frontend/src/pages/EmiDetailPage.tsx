import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { Field, inputClass } from "../components/Field";
import { PaidTag, Tag } from "../components/Tag";
import { dueRowClass, inr, todayIso } from "../money";
import type { EmiDetail, Installment } from "../types";

export default function EmiDetailPage() {
  const { id } = useParams();
  const [loan, setLoan] = useState<EmiDetail | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Installment | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editDue, setEditDue] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [settlement, setSettlement] = useState("");
  const [settledOn, setSettledOn] = useState(todayIso());
  const [settlementNotes, setSettlementNotes] = useState("");

  async function load() {
    if (!id) return;
    setLoan(await api.get<EmiDetail>(`/api/emis/${id}`));
  }

  useEffect(() => {
    void load();
  }, [id]);

  async function patch(installment: Installment, body: Record<string, unknown>) {
    setError("");
    try {
      await api.patch(`/api/emis/${id}/installments/${installment.id}`, body);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update EMI");
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    await patch(editing, {
      amount: Number(editAmount),
      due_date: editDue,
      notes: editNotes,
    });
    setEditing(null);
  }

  async function foreclose(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      setLoan(
        await api.post<EmiDetail>(`/api/emis/${id}/foreclose`, {
          settlement_amount: Number(settlement),
          settled_on: settledOn,
          notes: settlementNotes,
        }),
      );
      setSettlement("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not foreclose");
    }
  }

  if (!loan) return <p className="text-muted">Loading loan…</p>;

  return (
    <div className="space-y-6">
      <Link to="/emis" className="text-sm text-forest">
        ← All loans
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl">{loan.title}</h1>
          <p className="text-muted">
            {inr(loan.monthly_amount)} / month · {loan.months_left} unpaid · debt {inr(loan.remaining_debt)}
            {loan.status === "foreclosed" ? " · foreclosed" : ""}
          </p>
        </div>
      </div>
      {error && <p className="neg text-sm">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Due</th>
              <th className="px-4 py-3 font-medium">Paid on</th>
              <th className="px-4 py-3 font-medium">Kind</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loan.installments.map((row) => (
              <tr key={row.id} className={`border-b border-line/70 ${dueRowClass(row.due_date, row.status)}`}>
                <td className="px-4 py-3">{row.due_date}</td>
                <td className="px-4 py-3">{row.paid_on || "—"}</td>
                <td className="px-4 py-3">{row.kind}</td>
                <td className="px-4 py-3">{inr(row.amount)}</td>
                <td className="px-4 py-3">
                  {row.status === "paid" ? (
                    <PaidTag />
                  ) : row.status === "cancelled" ? (
                    <Tag intent="muted">Cancelled</Tag>
                  ) : (
                    <Tag intent="danger">Due</Tag>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-3">
                    {row.status !== "cancelled" && (
                      <button
                        className="text-forest"
                        onClick={() => patch(row, { status: row.status === "paid" ? "due" : "paid" })}
                      >
                        {row.status === "paid" ? "Mark due" : "Mark paid"}
                      </button>
                    )}
                    {row.status !== "cancelled" && (
                      <button
                        className="text-forest"
                        onClick={() => {
                          setEditing(row);
                          setEditAmount(String(row.amount));
                          setEditDue(row.due_date);
                          setEditNotes(row.notes);
                        }}
                      >
                        Edit
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <form className="card grid gap-3 p-5 md:grid-cols-2" onSubmit={saveEdit}>
          <h2 className="md:col-span-2 text-2xl">Edit installment</h2>
          <Field label="Amount (₹)">
            <input className={inputClass} type="number" min="1" step="0.01" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} required />
          </Field>
          <Field label="Due date">
            <input className={inputClass} type="date" value={editDue} onChange={(e) => setEditDue(e.target.value)} required />
          </Field>
          <Field label="Notes">
            <input className={inputClass} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
          </Field>
          <div className="flex items-end gap-2">
            <button className="rounded-full bg-forest px-4 py-2 text-paper">Save</button>
            <button type="button" className="rounded-full border border-line px-4 py-2" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loan.status !== "foreclosed" && (
        <form className="card grid gap-3 p-5 md:grid-cols-2" onSubmit={foreclose}>
          <h2 className="md:col-span-2 text-2xl">Foreclose loan</h2>
          <p className="md:col-span-2 text-sm text-muted">
            Unpaid EMIs are removed. Paid months stay as history. The settlement amount is taken from this month.
          </p>
          <Field label="Settlement amount (₹)">
            <input className={inputClass} type="number" min="1" step="0.01" value={settlement} onChange={(e) => setSettlement(e.target.value)} required />
          </Field>
          <Field label="Settlement date">
            <input className={inputClass} type="date" value={settledOn} onChange={(e) => setSettledOn(e.target.value)} required />
          </Field>
          <Field label="Notes">
            <input className={inputClass} value={settlementNotes} onChange={(e) => setSettlementNotes(e.target.value)} />
          </Field>
          <div className="flex items-end">
            <button className="rounded-full bg-rust px-4 py-2 text-paper">Foreclose and recalculate</button>
          </div>
        </form>
      )}
    </div>
  );
}
