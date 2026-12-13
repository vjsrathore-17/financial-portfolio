import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { YearStepper } from "../components/YearStepper";
import { inr, monthLabel, remainingAmount, remainingTone, signedInr } from "../money";
import type { CalendarMonth } from "../types";

export default function CalendarPage() {
  const current = new Date().getFullYear();
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get("year") || current);
  const year = Number.isFinite(requested) ? Math.min(2100, Math.max(2000, requested)) : current;
  const [months, setMonths] = useState<CalendarMonth[]>([]);

  useEffect(() => {
    void api.get<{ months: CalendarMonth[] }>(`/api/summary/calendar?year=${year}`).then((data) => setMonths(data.months));
  }, [year]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl">Calendar</h1>
          <p className="mt-1 text-muted">Due and paid amounts for each month in {year}.</p>
        </div>
        <YearStepper value={year} onChange={(next) => setParams({ year: String(next) })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {months.map((month) => {
          const remaining = remainingAmount(month.remaining_due, month.inflow, month.paid_out);
          return (
            <Link
              key={month.month}
              to={`/calendar/${year}/${month.month}`}
              className="card block p-5 transition hover:-translate-y-0.5"
            >
              <h2 className="text-2xl">{monthLabel(month.month)}</h2>
              <p className="mt-4 text-sm text-muted">Remaining</p>
              <p className={`font-display text-3xl ${remainingTone(remaining)}`}>{signedInr(remaining)}</p>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3">
                <QuietStat label="Spend" value={inr(month.outflow)} tone="neg" />
                <QuietStat label="Paid" value={inr(month.paid_out)} />
                <QuietStat label="In" value={inr(month.inflow)} tone="pos" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function QuietStat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-0.5 text-sm ${tone}`}>{value}</p>
    </div>
  );
}
