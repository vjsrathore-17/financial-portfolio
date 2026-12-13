function yearOptions(min: number, max: number) {
  const years: number[] = [];
  for (let year = min; year <= max; year += 1) years.push(year);
  return years;
}

export function YearStepper({
  value,
  onChange,
  min = 2000,
  max = 2100,
}: {
  value: number;
  onChange: (year: number) => void;
  min?: number;
  max?: number;
}) {
  const year = Math.min(max, Math.max(min, value));

  function step(delta: number) {
    const next = Math.min(max, Math.max(min, year + delta));
    if (next !== year) onChange(next);
  }

  return (
    <div className="year-stepper" role="group" aria-label="Year">
      <button
        type="button"
        className="year-stepper-btn"
        aria-label="Previous year"
        disabled={year <= min}
        onClick={() => step(-1)}
      >
        <Chevron dir="left" />
      </button>
      <label className="year-stepper-label">
        <span className="sr-only">Year</span>
        <select
          className="year-stepper-select"
          value={year}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {yearOptions(min, max).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="year-stepper-btn"
        aria-label="Next year"
        disabled={year >= max}
        onClick={() => step(1)}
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
