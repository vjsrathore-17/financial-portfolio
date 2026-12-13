from calendar import monthrange
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import Emi, EmiInstallment


def month_start(year: int, month: int) -> date:
    return date(year, month, 1)


def add_months(value: date, count: int) -> date:
    month_index = value.month - 1 + count
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    return date(year, month, 1)


def clamp_day(year: int, month: int, day: int) -> date:
    last = monthrange(year, month)[1]
    return date(year, month, min(day, last))


def occurrence_key(value: date) -> tuple[int, int]:
    return (value.year, value.month)


def schedule_dates(start_month: date, last_date: date, due_day: int) -> list[date]:
    cursor = month_start(start_month.year, start_month.month)
    end = month_start(last_date.year, last_date.month)
    dates: list[date] = []
    while cursor <= end:
        dates.append(clamp_day(cursor.year, cursor.month, due_day))
        cursor = add_months(cursor, 1)
    return dates


def sync_installments(db: Session, emi: Emi) -> None:
    existing = {
        occurrence_key(row.due_date)
        for row in emi.installments
        if row.kind == "scheduled"
    }
    for due in schedule_dates(emi.start_month, emi.last_date, emi.due_day):
        key = occurrence_key(due)
        if key in existing:
            continue
        db.add(
            EmiInstallment(
                emi_id=emi.id,
                due_date=due,
                amount=emi.monthly_amount,
                kind="scheduled",
                status="due",
            )
        )
        existing.add(key)


def open_end(end_date: date | None, start: date) -> date | None:
    if end_date and month_start(end_date.year, end_date.month) >= month_start(start.year, start.month):
        return end_date
    return None


def entry_horizon(end_date: date | None, today: date | None = None, until: date | None = None) -> date:
    today = today or date.today()
    far = date(today.year + 5, 12, 31)
    if until and until > far:
        far = until
    if end_date:
        return end_date
    return far


def recurring_due_on(tx, year: int, month: int, until: date | None = None) -> date | None:
    if getattr(tx, "kind", None) != "recurring" or not tx.occurred_on:
        return None
    start = month_start(tx.occurred_on.year, tx.occurred_on.month)
    if month_start(year, month) < start:
        return None
    last = entry_horizon(open_end(tx.end_date, tx.occurred_on), until=until)
    if month_start(year, month) > month_start(last.year, last.month):
        return None
    due_day = tx.day_of_month or tx.occurred_on.day
    return clamp_day(year, month, due_day)


def _retarget_payment(rows, row, paid_on: date, due_attr: str):
    due = getattr(row, due_attr)
    intended = occurrence_key(date(paid_on.year, due.month, 1))
    actual = occurrence_key(due)
    if intended >= actual:
        return row
    match = next(
        (
            other
            for other in rows
            if other.status == "due" and occurrence_key(getattr(other, due_attr)) == intended
        ),
        None,
    )
    return match if match is not None else row


def repair_shifted_payments(tx) -> None:
    by_month = {occurrence_key(row.occurred_on): row for row in tx.entries}
    for row in list(tx.entries):
        if row.status != "paid" or not row.paid_on:
            continue
        intended = occurrence_key(date(row.paid_on.year, row.occurred_on.month, 1))
        if intended >= occurrence_key(row.occurred_on):
            continue
        target = by_month.get(intended)
        if target is None or target.id == row.id or target.status != "due":
            continue
        target.status = "paid"
        target.paid_on = row.paid_on
        row.status = "due"
        row.paid_on = None


def apply_entry_paid(tx, row, paid_on: date):
    if tx.kind == "recurring":
        row = _retarget_payment(tx.entries, row, paid_on, "occurred_on")
    row.status = "paid"
    row.paid_on = paid_on
    return row


def repair_shifted_installments(emi) -> None:
    scheduled = [row for row in emi.installments if row.kind == "scheduled"]
    by_month = {occurrence_key(row.due_date): row for row in scheduled}
    for row in scheduled:
        if row.status != "paid" or not row.paid_on:
            continue
        intended = occurrence_key(date(row.paid_on.year, row.due_date.month, 1))
        if intended >= occurrence_key(row.due_date):
            continue
        target = by_month.get(intended)
        if target is None or target.id == row.id or target.status != "due":
            continue
        target.status = "paid"
        target.paid_on = row.paid_on
        row.status = "due"
        row.paid_on = None


def apply_installment_paid(emi, row, paid_on: date):
    if row.kind == "scheduled":
        row = _retarget_payment(
            [item for item in emi.installments if item.kind == "scheduled"],
            row,
            paid_on,
            "due_date",
        )
    row.status = "paid"
    row.paid_on = paid_on
    return row


def close_recurring_keep_paid(db: Session, tx) -> None:
    for row in list(tx.entries):
        if row.status != "paid":
            db.delete(row)
    db.flush()
    paid = [row for row in tx.entries if row.status == "paid"]
    if not paid:
        db.delete(tx)
        return
    tx.end_date = max(row.occurred_on for row in paid)


def sync_entries(db: Session, tx, until: date | None = None) -> None:
    from app.models import LedgerEntry

    if tx.kind == "recurring":
        due_day = tx.day_of_month or tx.occurred_on.day
        last = entry_horizon(open_end(tx.end_date, tx.occurred_on), until=until)
        dates = schedule_dates(tx.occurred_on, last, due_day)
    else:
        dates = [tx.occurred_on]
    wanted = {occurrence_key(occurred) for occurred in dates}
    for row in list(tx.entries):
        key = occurrence_key(row.occurred_on)
        if row.status == "paid":
            continue
        if key not in wanted:
            db.delete(row)
            continue
        row.amount = tx.amount
        if tx.flow in {"lent", "borrowed"} and tx.due_date:
            row.due_date = tx.due_date
        if tx.kind == "recurring":
            row.occurred_on = next(occurred for occurred in dates if occurrence_key(occurred) == key)
            row.due_date = row.occurred_on
    db.flush()
    existing = {occurrence_key(row.occurred_on) for row in tx.entries}
    for occurred in dates:
        key = occurrence_key(occurred)
        if key in existing:
            continue
        due = tx.due_date if tx.kind != "recurring" and tx.due_date else occurred
        waiting = tx.flow in {"lent", "borrowed"} or tx.kind == "recurring"
        already_happened = occurred <= date.today() and not waiting
        db.add(
            LedgerEntry(
                transaction_id=tx.id,
                occurred_on=occurred,
                due_date=due,
                amount=tx.amount,
                status="paid" if already_happened else "due",
                paid_on=occurred if already_happened else None,
            )
        )
        existing.add(key)


def ensure_recurring_entries(db: Session, user, until: date | None = None) -> None:
    for tx in user.transactions:
        if tx.kind != "recurring":
            continue
        repair_shifted_payments(tx)
        sync_entries(db, tx, until=until)
    for emi in user.emis:
        if emi.status == "foreclosed":
            continue
        repair_shifted_installments(emi)
        sync_installments(db, emi)
    db.commit()


def foreclose_loan(db: Session, emi: Emi, settlement_amount: Decimal, settled_on: date, notes: str = "") -> None:
    for row in list(emi.installments):
        if row.status != "paid":
            db.delete(row)
    db.flush()
    emi.status = "foreclosed"
    emi.is_active = False
    emi.settlement_amount = settlement_amount
    emi.foreclosed_on = settled_on
    emi.last_date = settled_on
    db.add(
        EmiInstallment(
            emi_id=emi.id,
            due_date=settled_on,
            amount=settlement_amount,
            kind="settlement",
            status="paid",
            paid_on=settled_on,
            notes=notes or "Loan foreclosure settlement",
        )
    )
