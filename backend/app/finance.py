from datetime import date, timedelta
from decimal import Decimal

from app.models import Emi, EmiInstallment, User
from app.schedule import occurrence_key, recurring_due_on

ZERO = Decimal("0.00")


def money(value: Decimal | int | float) -> Decimal:
    return Decimal(value).quantize(Decimal("0.01"))


def due_installments(emi: Emi) -> list[EmiInstallment]:
    return [row for row in emi.installments if row.status == "due"]


def emi_months_left(emi: Emi) -> int:
    return len(due_installments(emi))


def remaining_debt_for(emi: Emi) -> Decimal:
    return money(sum((row.amount for row in due_installments(emi)), ZERO))


def emi_debt(emis: list[Emi]) -> Decimal:
    return money(sum((remaining_debt_for(emi) for emi in emis), ZERO))


def borrowed_debt(user: User) -> Decimal:
    total = ZERO
    for tx in user.transactions:
        if _flow(tx) != "borrowed":
            continue
        for row in tx.entries:
            if row.status == "due":
                total += row.amount
    return money(total)


def expense_debt(user: User) -> Decimal:
    total = ZERO
    for tx in user.transactions:
        if _flow(tx) != "expense" or tx.kind in {"recurring", "emi"}:
            continue
        for row in tx.entries:
            if row.status == "due":
                total += row.amount
    return money(total)


def remaining_debt(user: User) -> Decimal:
    return money(emi_debt(user.emis) + expense_debt(user) + borrowed_debt(user))


def receivable(user: User) -> Decimal:
    total = ZERO
    for tx in user.transactions:
        if tx.flow != "lent":
            continue
        for row in tx.entries:
            if row.status == "due":
                total += row.amount
    return money(total)


def upcoming_reminders(user: User, limit: int = 24) -> list[dict]:
    horizon = date.today() + timedelta(days=60)
    rows: list[dict] = []

    def take(due: date) -> bool:
        return due <= horizon

    for emi in user.emis:
        for inst in due_installments(emi):
            if not take(inst.due_date):
                continue
            title = emi.title
            if inst.kind == "settlement":
                title = f"{emi.title} (settlement)"
            rows.append(
                {
                    "id": f"emi:{inst.id}",
                    "title": title,
                    "amount": money(inst.amount),
                    "due_date": inst.due_date,
                    "direction": "pay",
                    "source": "emi",
                }
            )
    for tx in user.transactions:
        for entry in tx.entries:
            if entry.status != "due" or not take(entry.due_date):
                continue
            if tx.flow == "lent":
                rows.append(
                    {
                        "id": f"lent:{entry.id}",
                        "title": tx.title,
                        "amount": money(entry.amount),
                        "due_date": entry.due_date,
                        "direction": "receive",
                        "source": "lent",
                    }
                )
            elif tx.flow == "borrowed":
                rows.append(
                    {
                        "id": f"borrow:{entry.id}",
                        "title": tx.title,
                        "amount": money(entry.amount),
                        "due_date": entry.due_date,
                        "direction": "pay",
                        "source": "borrowed",
                    }
                )
    rows.sort(key=lambda item: item["due_date"])
    return rows[:limit]


def cash_stamp(paid_on: date | None, fallback: date) -> date:
    return paid_on or fallback


def cash_start(user: User) -> date:
    created = user.created_at
    if created is None:
        return date.min
    return created.date()


def _flow(tx) -> str:
    return (tx.flow or "").strip().lower()


def in_cash_window(stamp: date | None, user: User, as_of: date, scheduled: bool) -> bool:
    if stamp is None or stamp > as_of:
        return False
    if scheduled and stamp < cash_start(user):
        return False
    return True


def inflow_stamp(row, tx) -> date | None:
    flow = _flow(tx)
    if flow in {"income", "profit"}:
        if row.status == "paid":
            return cash_stamp(row.paid_on, row.occurred_on)
        if tx.kind != "recurring":
            return row.occurred_on
        return None
    if flow == "lent" and row.status == "paid":
        return cash_stamp(row.paid_on, row.due_date)
    if flow == "borrowed":
        return row.occurred_on
    return None


def outflow_stamp(row, tx=None, source: str = "transaction") -> date | None:
    if source == "emi":
        if row.status != "paid":
            return None
        return cash_stamp(row.paid_on, row.due_date)
    flow = _flow(tx) if tx is not None else ""
    if flow == "lent":
        return row.occurred_on
    if flow in {"income", "profit"}:
        return None
    if flow == "borrowed":
        if row.status != "paid":
            return None
        return cash_stamp(row.paid_on, row.due_date)
    if row.status != "paid":
        return None
    return cash_stamp(row.paid_on, row.occurred_on)


def cash_books(user: User, as_of: date | None = None) -> dict:
    as_of = as_of or date.today()
    incoming = ZERO
    outgoing = ZERO
    for emi in user.emis:
        for row in emi.installments:
            stamp = outflow_stamp(row, source="emi")
            if in_cash_window(stamp, user, as_of, scheduled=True):
                outgoing += row.amount
    for tx in user.transactions:
        if tx.kind == "emi":
            continue
        scheduled = tx.kind == "recurring"
        for row in tx.entries:
            received = inflow_stamp(row, tx)
            if in_cash_window(received, user, as_of, scheduled):
                incoming += row.amount
            spent = outflow_stamp(row, tx)
            if in_cash_window(spent, user, as_of, scheduled):
                outgoing += row.amount
    opening = money(user.starting_balance or 0)
    return {
        "starting_balance": opening,
        "incoming": money(incoming),
        "outgoing": money(outgoing),
        "account_balance": money(opening + incoming - outgoing),
    }


def account_balance(user: User, as_of: date | None = None) -> Decimal:
    return cash_books(user, as_of)["account_balance"]


def cash_month_entries(user: User, year: int, month: int) -> list[dict]:
    as_of = date.today()
    items: list[dict] = []

    def take(source: str, item_id: str, title: str, amount, flow: str, kind: str, stamp: date | None, scheduled: bool) -> None:
        if not in_cash_window(stamp, user, as_of, scheduled):
            return
        if stamp is None or stamp.year != year or stamp.month != month:
            return
        items.append(
            {
                "source": source,
                "id": item_id,
                "title": title,
                "amount": money(amount),
                "flow": flow,
                "kind": kind,
                "status": "paid",
                "occurred_on": stamp,
            }
        )

    for emi in user.emis:
        for row in emi.installments:
            stamp = outflow_stamp(row, source="emi")
            label = emi.title
            if row.kind == "settlement":
                label = f"{emi.title} (settlement)"
            take("emi", str(row.id), label, row.amount, "expense", row.kind, stamp, True)
    for tx in user.transactions:
        if tx.kind == "emi":
            continue
        scheduled = tx.kind == "recurring"
        for row in tx.entries:
            received = inflow_stamp(row, tx)
            flow = _flow(tx)
            if received:
                title = f"Borrowed · {tx.title}" if flow == "borrowed" else tx.title
                take("transaction", f"{row.id}-in", title, row.amount, "income" if flow in {"lent", "borrowed"} else tx.flow, tx.kind, received, scheduled)
            spent = outflow_stamp(row, tx)
            if spent:
                title = {"lent": f"Lent · {tx.title}", "borrowed": f"Repaid · {tx.title}"}.get(flow, tx.title)
                take("transaction", f"{row.id}-out", title, row.amount, "expense" if flow in {"lent", "borrowed"} else tx.flow, tx.kind, spent, scheduled)
    items.sort(key=lambda row: (row["occurred_on"] or date(year, month, 1), row["title"]))
    return items


def farthest_due_date(user: User) -> date | None:
    dates = [row.due_date for emi in user.emis for row in due_installments(emi)]
    for tx in user.transactions:
        for row in tx.entries:
            if _flow(tx) == "borrowed" and row.status == "due":
                dates.append(row.due_date)
    return max(dates) if dates else None


def month_items(user: User, year: int, month: int) -> list[dict]:
    items: list[dict] = []

    def add(
        source: str,
        item_id: str,
        title: str,
        amount,
        flow: str,
        kind: str,
        stamp: date,
        status: str,
    ) -> None:
        if stamp.year != year or stamp.month != month:
            return
        items.append(
            {
                "source": source,
                "id": item_id,
                "title": title,
                "amount": money(amount),
                "flow": flow,
                "kind": kind,
                "status": status,
                "occurred_on": stamp,
            }
        )

    for emi in user.emis:
        for row in emi.installments:
            if row.status == "cancelled":
                continue
            label = emi.title
            if row.kind == "settlement":
                label = f"{emi.title} (settlement)"
            add("emi", str(row.id), label, row.amount, "expense", row.kind, row.due_date, row.status)

    paid_months = {
        (tx.id, *occurrence_key(row.occurred_on))
        for tx in user.transactions
        for row in tx.entries
        if row.status == "paid"
    }

    for tx in user.transactions:
        if tx.kind == "emi":
            continue
        for row in tx.entries:
            if row.status == "due" and (tx.id, *occurrence_key(row.occurred_on)) in paid_months:
                continue
            if tx.flow == "lent":
                add(
                    "transaction",
                    f"{row.id}-out",
                    f"Lent · {tx.title}",
                    row.amount,
                    "expense",
                    "lent",
                    row.occurred_on,
                    "paid",
                )
                if row.status == "paid":
                    add(
                        "transaction",
                        f"{row.id}-in",
                        f"Received · {tx.title}",
                        row.amount,
                        "income",
                        "lent",
                        cash_stamp(row.paid_on, row.due_date),
                        "paid",
                    )
                continue
            if tx.flow == "borrowed":
                add(
                    "transaction",
                    f"{row.id}-in",
                    f"Borrowed · {tx.title}",
                    row.amount,
                    "income",
                    "borrowed",
                    row.occurred_on,
                    "paid",
                )
                repay_on = cash_stamp(row.paid_on, row.due_date) if row.status == "paid" else row.due_date
                add(
                    "transaction",
                    f"{row.id}-out",
                    f"Repay · {tx.title}",
                    row.amount,
                    "expense",
                    "borrowed",
                    repay_on,
                    row.status,
                )
                continue
            add("transaction", str(row.id), tx.title, row.amount, tx.flow, tx.kind, row.occurred_on, row.status)

        if tx.kind != "recurring":
            continue
        due = recurring_due_on(tx, year, month)
        if due is None or (tx.id, year, month) in paid_months:
            continue
        if any(occurrence_key(row.occurred_on) == (year, month) for row in tx.entries):
            continue
        add("transaction", f"{tx.id}-{year}-{month}", tx.title, tx.amount, tx.flow, tx.kind, due, "due")

    items.sort(key=lambda row: (row["occurred_on"] or date(year, month, 1), row["title"]))
    return items


def totals_from_items(items: list[dict]) -> dict[str, Decimal]:
    inflow = ZERO
    outflow = ZERO
    remaining_due = ZERO
    paid_out = ZERO
    emi_due = ZERO
    spend_total = ZERO
    from_income = ZERO
    borrowed_due = ZERO
    paid_income = ZERO
    paid_from_income = ZERO
    for item in items:
        amount = money(item["amount"])
        if item["flow"] in {"income", "profit"}:
            inflow += amount
            if item["status"] == "paid":
                paid_income += amount
            continue
        outflow += amount
        if item["status"] == "paid":
            paid_out += amount
        else:
            remaining_due += amount
        if item["kind"] in {"scheduled", "settlement", "emi"}:
            emi_due += amount
        elif item["kind"] == "borrowed":
            if item["status"] == "due":
                borrowed_due += amount
        else:
            spend_total += amount
            from_income += amount
            if item["status"] == "paid":
                paid_from_income += amount
    net = inflow - outflow
    leftover = net
    return {
        "inflow": money(inflow),
        "outflow": money(outflow),
        "remaining_due": money(remaining_due),
        "paid_out": money(paid_out),
        "net": money(net),
        "emi_due": money(emi_due),
        "spend_total": money(spend_total),
        "from_income": money(from_income),
        "borrowed_due": money(borrowed_due),
        "leftover": money(leftover),
    }


def month_end(year: int, month: int) -> date:
    from calendar import monthrange

    return date(year, month, monthrange(year, month)[1])


def month_summary(user: User, year: int, month: int) -> dict:
    from datetime import timedelta

    items = month_items(user, year, month)
    totals = totals_from_items(items)
    as_of = min(date.today(), month_end(year, month))
    previous = date(year, month, 1) - timedelta(days=1)
    opening = account_balance(user, previous)
    closing = account_balance(user, as_of)
    return {
        "year": year,
        "month": month,
        "inflow": totals["inflow"],
        "outflow": totals["outflow"],
        "remaining_due": totals["remaining_due"],
        "paid_out": totals["paid_out"],
        "net": totals["net"],
        "emi_due": totals["emi_due"],
        "spend_total": totals["spend_total"],
        "from_income": totals["from_income"],
        "borrowed_due": totals["borrowed_due"],
        "leftover": totals["leftover"],
        "opening_balance": opening,
        "closing_balance": closing,
        "items": items,
    }
