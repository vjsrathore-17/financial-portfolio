export type User = {
  id: string;
  email: string;
  name: string;
  starting_balance: string | number;
  onboarding_complete: boolean;
  created_at: string;
};

export type Emi = {
  id: string;
  title: string;
  monthly_amount: string | number;
  months_left: number;
  remaining_debt: string | number;
  due_day: number;
  start_month: string;
  last_date: string;
  notes: string;
  is_active: boolean;
  status: "active" | "foreclosed";
  settlement_amount: string | number | null;
  foreclosed_on: string | null;
};

export type Installment = {
  id: string;
  emi_id: string;
  due_date: string;
  amount: string | number;
  kind: "scheduled" | "settlement";
  status: "due" | "paid" | "cancelled";
  paid_on: string | null;
  notes: string;
};

export type EmiDetail = Emi & {
  installments: Installment[];
};

export type LedgerEntry = {
  id: string;
  transaction_id: string;
  occurred_on: string;
  due_date: string;
  amount: string | number;
  status: "due" | "paid";
  paid_on: string | null;
  notes: string;
  title?: string | null;
  flow?: string | null;
  kind?: string | null;
};

export type Tx = {
  id: string;
  title: string;
  amount: string | number;
  flow: "income" | "profit" | "expense" | "lent" | "borrowed";
  kind: "one_time" | "recurring" | "emi";
  occurred_on: string;
  end_date: string | null;
  day_of_month: number;
  due_date: string | null;
  notes: string;
  emi_id: string | null;
  entries: LedgerEntry[];
};

export type MonthItem = {
  source: string;
  id: string;
  title: string;
  amount: string | number;
  flow: string;
  kind: string;
  status?: string | null;
  occurred_on: string | null;
};

export type MonthSummary = {
  year: number;
  month: number;
  inflow: string | number;
  outflow: string | number;
  remaining_due: string | number;
  paid_out: string | number;
  net: string | number;
  emi_due: string | number;
  spend_total: string | number;
  from_income: string | number;
  borrowed_due: string | number;
  leftover: string | number;
  opening_balance: string | number;
  closing_balance: string | number;
  items: MonthItem[];
};

export type CalendarMonth = {
  year: number;
  month: number;
  inflow: string | number;
  outflow: string | number;
  remaining_due: string | number;
  paid_out: string | number;
  net: string | number;
  emi_due: string | number;
};

export type Reminder = {
  id: string;
  title: string;
  amount: string | number;
  due_date: string;
  direction: "pay" | "receive";
  source: string;
};

export type Dashboard = {
  remaining_debt: string | number;
  emi_debt: string | number;
  expense_debt: string | number;
  borrowed_debt: string | number;
  receivable: string | number;
  starting_balance: string | number;
  account_balance: string | number;
  cash_in: string | number;
  cash_out: string | number;
  cash_this_month: string | number;
  cash_month_in: string | number;
  cash_month_out: string | number;
  cash_month_items: MonthItem[];
  months_left_max: number;
  last_emi_date: string | null;
  this_month: MonthSummary;
  active_emi_count: number;
  reminders: Reminder[];
};
