from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: UUID
    email: str
    name: str
    starting_balance: Decimal
    onboarding_complete: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    starting_balance: Decimal | None = None
    onboarding_complete: bool | None = None


class EmiIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    monthly_amount: Decimal = Field(gt=0)
    due_day: int = Field(default=5, ge=1, le=28)
    start_month: date
    last_date: date
    notes: str = ""
    is_active: bool = True

    @field_validator("start_month")
    @classmethod
    def first_of_month(cls, value: date) -> date:
        return date(value.year, value.month, 1)

    @model_validator(mode="after")
    def last_date_after_start(self) -> "EmiIn":
        start = date(self.start_month.year, self.start_month.month, 1)
        end = date(self.last_date.year, self.last_date.month, 1)
        if end < start:
            raise ValueError("EMI last date must be on or after the start month")
        return self


class EmiOut(BaseModel):
    id: UUID
    title: str
    monthly_amount: Decimal
    months_left: int
    remaining_debt: Decimal
    due_day: int
    start_month: date
    last_date: date
    notes: str
    is_active: bool
    status: str
    settlement_amount: Decimal | None
    foreclosed_on: date | None

    model_config = {"from_attributes": True}


class InstallmentOut(BaseModel):
    id: UUID
    emi_id: UUID
    due_date: date
    amount: Decimal
    kind: str
    status: str
    paid_on: date | None
    notes: str

    model_config = {"from_attributes": True}


class InstallmentUpdate(BaseModel):
    due_date: date | None = None
    amount: Decimal | None = Field(default=None, gt=0)
    notes: str | None = None
    status: str | None = None
    paid_on: date | None = None

    @field_validator("status")
    @classmethod
    def valid_status(cls, value: str | None) -> str | None:
        if value is not None and value not in {"due", "paid", "cancelled"}:
            raise ValueError("status must be due, paid, or cancelled")
        return value


class ForecloseIn(BaseModel):
    settlement_amount: Decimal = Field(gt=0)
    settled_on: date
    notes: str = ""


class EmiDetailOut(EmiOut):
    installments: list[InstallmentOut] = []


class OnboardingIn(BaseModel):
    starting_balance: Decimal = Decimal("0.00")
    emis: list[EmiIn] = []


class TransactionIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    amount: Decimal = Field(gt=0)
    flow: str
    kind: str
    occurred_on: date
    end_date: date | None = None
    day_of_month: int = Field(default=1, ge=1, le=28)
    due_date: date | None = None
    notes: str = ""
    emi_id: UUID | None = None

    @field_validator("flow")
    @classmethod
    def valid_flow(cls, value: str) -> str:
        if value not in {"income", "profit", "expense", "lent", "borrowed"}:
            raise ValueError("flow must be income, profit, expense, lent, or borrowed")
        return value

    @field_validator("kind")
    @classmethod
    def valid_kind(cls, value: str) -> str:
        if value not in {"one_time", "recurring", "emi"}:
            raise ValueError("kind must be one_time, recurring, or emi")
        return value

    @model_validator(mode="after")
    def lent_and_borrowed_need_due(self) -> "TransactionIn":
        if self.flow in {"lent", "borrowed"}:
            if not self.due_date:
                if self.flow == "lent":
                    raise ValueError("Lent money needs a date you should receive it back")
                raise ValueError("Borrowed money needs a date you should repay it by")
            if self.due_date < self.occurred_on:
                raise ValueError("The due date cannot be before the date of the transaction")
            if self.flow == "borrowed" and self.kind == "recurring":
                raise ValueError("Borrowed money cannot repeat monthly")
        else:
            self.due_date = None
        return self


class LedgerEntryOut(BaseModel):
    id: UUID
    transaction_id: UUID
    occurred_on: date
    due_date: date
    amount: Decimal
    status: str
    paid_on: date | None
    notes: str
    title: str | None = None
    flow: str | None = None
    kind: str | None = None

    model_config = {"from_attributes": True}


class LedgerEntryUpdate(BaseModel):
    occurred_on: date | None = None
    due_date: date | None = None
    amount: Decimal | None = Field(default=None, gt=0)
    notes: str | None = None
    status: str | None = None
    paid_on: date | None = None

    @field_validator("status")
    @classmethod
    def valid_status(cls, value: str | None) -> str | None:
        if value is not None and value not in {"due", "paid"}:
            raise ValueError("status must be due or paid")
        return value


class TransactionOut(BaseModel):
    id: UUID
    title: str
    amount: Decimal
    flow: str
    kind: str
    occurred_on: date
    end_date: date | None
    day_of_month: int
    due_date: date | None
    notes: str
    emi_id: UUID | None
    entries: list[LedgerEntryOut] = []

    model_config = {"from_attributes": True}


class MonthItem(BaseModel):
    source: str
    id: str
    title: str
    amount: Decimal
    flow: str
    kind: str
    status: str | None = None
    occurred_on: date | None = None


class MonthSummary(BaseModel):
    year: int
    month: int
    inflow: Decimal
    outflow: Decimal
    remaining_due: Decimal = Decimal("0.00")
    paid_out: Decimal = Decimal("0.00")
    net: Decimal
    emi_due: Decimal
    spend_total: Decimal
    from_income: Decimal
    borrowed_due: Decimal
    leftover: Decimal
    opening_balance: Decimal = Decimal("0.00")
    closing_balance: Decimal = Decimal("0.00")
    items: list[MonthItem] = []


class CalendarMonth(BaseModel):
    year: int
    month: int
    inflow: Decimal
    outflow: Decimal
    remaining_due: Decimal = Decimal("0.00")
    paid_out: Decimal = Decimal("0.00")
    net: Decimal
    emi_due: Decimal


class CalendarOut(BaseModel):
    year: int
    months: list[CalendarMonth]


class ReminderOut(BaseModel):
    id: str
    title: str
    amount: Decimal
    due_date: date
    direction: str  # pay | receive
    source: str


class DashboardOut(BaseModel):
    remaining_debt: Decimal
    emi_debt: Decimal
    expense_debt: Decimal = Decimal("0.00")
    borrowed_debt: Decimal
    receivable: Decimal
    starting_balance: Decimal
    account_balance: Decimal
    cash_in: Decimal
    cash_out: Decimal
    cash_this_month: Decimal
    cash_month_in: Decimal = Decimal("0.00")
    cash_month_out: Decimal = Decimal("0.00")
    cash_month_items: list[MonthItem] = []
    months_left_max: int
    last_emi_date: date | None
    this_month: MonthSummary
    active_emi_count: int
    reminders: list[ReminderOut] = []
