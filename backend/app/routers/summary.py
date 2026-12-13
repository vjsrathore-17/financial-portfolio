from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.finance import (
    account_balance,
    borrowed_debt,
    cash_books,
    cash_month_entries,
    emi_debt,
    emi_months_left,
    expense_debt,
    farthest_due_date,
    money,
    month_summary,
    receivable,
    remaining_debt,
    upcoming_reminders,
)
from app.models import User
from app.schedule import ensure_recurring_entries
from app.schemas import CalendarMonth, CalendarOut, DashboardOut, MonthItem, MonthSummary, ReminderOut

router = APIRouter(prefix="/api/summary", tags=["summary"])


def as_month(summary: dict) -> MonthSummary:
    return MonthSummary(
        **{k: v for k, v in summary.items() if k != "items"},
        items=[MonthItem(**item) for item in summary["items"]],
    )


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> DashboardOut:
    ensure_recurring_entries(db, user)
    today = date.today()
    books = cash_books(user, today)
    cash_rows = cash_month_entries(user, today.year, today.month)
    cash_month_in = money(sum((row["amount"] for row in cash_rows if row["flow"] in {"income", "profit"}), Decimal("0")))
    cash_month_out = money(sum((row["amount"] for row in cash_rows if row["flow"] not in {"income", "profit"}), Decimal("0")))
    lefts = [emi_months_left(emi) for emi in user.emis]
    return DashboardOut(
        remaining_debt=remaining_debt(user),
        emi_debt=emi_debt(user.emis),
        expense_debt=expense_debt(user),
        borrowed_debt=borrowed_debt(user),
        receivable=receivable(user),
        starting_balance=books["starting_balance"],
        account_balance=books["account_balance"],
        cash_in=books["incoming"],
        cash_out=books["outgoing"],
        cash_this_month=money(cash_month_in - cash_month_out),
        cash_month_in=cash_month_in,
        cash_month_out=cash_month_out,
        cash_month_items=[MonthItem(**row) for row in cash_rows],
        months_left_max=max(lefts) if lefts else 0,
        last_emi_date=farthest_due_date(user),
        this_month=as_month(month_summary(user, today.year, today.month)),
        active_emi_count=len([emi for emi in user.emis if emi_months_left(emi) > 0]),
        reminders=[ReminderOut(**row) for row in upcoming_reminders(user)],
    )


@router.get("/calendar", response_model=CalendarOut)
def calendar_view(
    year: int = Query(..., ge=2000, le=2100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CalendarOut:
    ensure_recurring_entries(db, user, until=date(year, 12, 31))
    months = []
    for month in range(1, 13):
        summary = month_summary(user, year, month)
        months.append(
            CalendarMonth(
                year=year,
                month=month,
                inflow=summary["inflow"],
                outflow=summary["outflow"],
                remaining_due=summary["remaining_due"],
                paid_out=summary["paid_out"],
                net=summary["net"],
                emi_due=summary["emi_due"],
            )
        )
    return CalendarOut(year=year, months=months)


@router.get("/month", response_model=MonthSummary)
def month_view(
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MonthSummary:
    ensure_recurring_entries(db, user, until=date(year, 12, 31))
    return as_month(month_summary(user, year, month))
