export function num(value: string | number | null | undefined): number {
  return Number(value || 0);
}

export function inr(value: string | number | null | undefined, digits = 0): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(num(value));
}

export function signedInr(value: string | number | null | undefined): string {
  const amount = num(value);
  const formatted = inr(Math.abs(amount));
  if (amount > 0) return `+${formatted}`;
  if (amount < 0) return `−${formatted}`;
  return formatted;
}

export function remainingAmount(
  remainingDue: string | number | null | undefined,
  inflow: string | number | null | undefined,
  paidOut: string | number | null | undefined,
): number {
  const due = num(remainingDue);
  if (due > 0) return -due;
  const left = num(inflow) - num(paidOut);
  if (left > 0) return left;
  return 0;
}

export function remainingTone(amount: number): string {
  if (amount > 0) return "pos";
  if (amount < 0) return "neg";
  return "text-muted";
}

export function monthLabel(month: number): string {
  return new Date(2026, month - 1, 1).toLocaleString("en-IN", { month: "short" });
}

export function monthLong(month: number): string {
  return new Date(2026, month - 1, 1).toLocaleString("en-IN", { month: "long" });
}

export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function toIsoDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function shiftIso(value: string, days: number): string {
  const next = parseIsoDate(value);
  next.setDate(next.getDate() + days);
  return toIsoDate(next);
}

export function monthStartIso(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export type DueUrgency = "overdue" | "soon" | "";

export function dueUrgency(
  dueDate: string | null | undefined,
  status?: string | null,
  payable = true,
): DueUrgency {
  if (!payable || !dueDate || status === "paid" || status === "cancelled") return "";
  const due = parseIsoDate(dueDate);
  const today = parseIsoDate(todayIso());
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  if (days <= 0) return "overdue";
  if (days <= 5) return "soon";
  return "";
}

export function dueRowClass(dueDate: string | null | undefined, status?: string | null, payable = true): string {
  const urgency = dueUrgency(dueDate, status, payable);
  if (urgency === "overdue") return "due-overdue";
  if (urgency === "soon") return "due-soon";
  return "";
}
