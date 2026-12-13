import { monthLabel } from "../money";

export type YearMonth = { year: number; month: number };

export function thisMonth(): YearMonth {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function ymKey({ year, month }: YearMonth) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth(value: YearMonth, delta: number): YearMonth {
  const index = value.year * 12 + (value.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function MonthStepper({
  value,
  onChange,
  min = { year: 2000, month: 1 },
  max = { year: 2100, month: 12 },
}: {
  value: YearMonth;
  onChange: (next: YearMonth) => void;
  min?: YearMonth;
  max?: YearMonth;
}) {
  const atMin = ymKey(value) <= ymKey(min);
  const atMax = ymKey(value) >= ymKey(max);

  return (
    <div className="year-stepper" role="group" aria-label="Month">
      <button
        type="button"
        className="year-stepper-btn"
        aria-label="Previous month"
        disabled={atMin}
        onClick={() => onChange(shiftMonth(value, -1))}
      >
        <Chevron dir="left" />
      </button>
      <span className="year-stepper-month">
        {monthLabel(value.month)} {value.year}
      </span>
      <button
        type="button"
        className="year-stepper-btn"
        aria-label="Next month"
        disabled={atMax}
        onClick={() => onChange(shiftMonth(value, 1))}
      >
        <Chevron dir="right" />
      </button>
    </div>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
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
