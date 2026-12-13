"""Transform existing EMI loans into installment rows. Does not drop user data.

From backend/:

    python migrate_emis.py
"""

from datetime import date

from sqlalchemy import inspect, text

from app.db import SessionLocal, engine
from app.models import Base, Emi, Transaction
from app.schedule import clamp_day, month_start, sync_entries, sync_installments


def table_names(insp) -> set[str]:
    return set(insp.get_table_names())


def columns(insp, table: str) -> set[str]:
    if table not in table_names(insp):
        return set()
    return {col["name"] for col in insp.get_columns(table)}


def add_column(conn, ddl: str) -> None:
    conn.execute(text(ddl))


def migrate_legacy_borrowed(conn) -> int:
    """Borrowed is now its own flow. Turn the old "borrowed" checkbox on spends into plain spends.

    Unpaid rows move to their old pay-by month so they stay due when they were due. Paid rows keep
    their dates, so cash history does not change. Safe to run more than once.
    """
    tx_cols = columns(inspect(engine), "transactions")
    if "borrowed" not in tx_cols:
        return 0
    legacy = "SELECT id FROM transactions WHERE borrowed = true AND flow = 'expense' AND kind = 'one_time'"
    unpaid_only = (
        "NOT EXISTS (SELECT 1 FROM ledger_entries p WHERE p.transaction_id = transactions.id AND p.status = 'paid')"
    )
    conn.execute(
        text(
            f"""
            UPDATE ledger_entries
            SET occurred_on = due_date
            WHERE status = 'due' AND due_date IS NOT NULL AND transaction_id IN ({legacy})
            """
        )
    )
    conn.execute(
        text(
            f"""
            UPDATE transactions
            SET occurred_on = due_date
            WHERE borrowed = true AND flow = 'expense' AND kind = 'one_time'
              AND due_date IS NOT NULL AND {unpaid_only}
            """
        )
    )
    conn.execute(
        text("UPDATE ledger_entries SET borrowed = false WHERE borrowed = true")
    )
    result = conn.execute(
        text("UPDATE transactions SET borrowed = false, due_date = NULL WHERE borrowed = true AND flow = 'expense'")
    )
    return result.rowcount or 0


def main() -> None:
    insp = inspect(engine)
    if "emis" not in table_names(insp):
        Base.metadata.create_all(bind=engine)
        print("No existing emis table. Created a fresh schema.")
        return

    with engine.begin() as conn:
        emi_cols = columns(insp, "emis")
        if "last_date" not in emi_cols:
            add_column(conn, "ALTER TABLE emis ADD COLUMN last_date date")
        if "status" not in emi_cols:
            add_column(conn, "ALTER TABLE emis ADD COLUMN status varchar(20) DEFAULT 'active'")
        if "settlement_amount" not in emi_cols:
            add_column(conn, "ALTER TABLE emis ADD COLUMN settlement_amount numeric(14, 2)")
        if "foreclosed_on" not in emi_cols:
            add_column(conn, "ALTER TABLE emis ADD COLUMN foreclosed_on date")

        insp = inspect(engine)
        emi_cols = columns(insp, "emis")
        if "remaining_months" in emi_cols:
            conn.execute(
                text(
                    """
                    UPDATE emis
                    SET last_date = (
                        (date_trunc('month', start_month)::date
                         + (remaining_months - 1) * interval '1 month')::date
                    )
                    WHERE last_date IS NULL AND remaining_months IS NOT NULL AND remaining_months > 0
                    """
                )
            )
        conn.execute(
            text(
                """
                UPDATE emis
                SET last_date = start_month
                WHERE last_date IS NULL
                """
            )
        )
        conn.execute(text("UPDATE emis SET status = 'active' WHERE status IS NULL"))
        conn.execute(text("ALTER TABLE emis ALTER COLUMN last_date SET NOT NULL"))

        tx_cols = columns(inspect(engine), "transactions")
        if "transactions" in table_names(inspect(engine)):
            if "borrowed" not in tx_cols:
                add_column(conn, "ALTER TABLE transactions ADD COLUMN borrowed boolean DEFAULT false")
            if "due_date" not in tx_cols:
                add_column(conn, "ALTER TABLE transactions ADD COLUMN due_date date")

    Base.metadata.create_all(bind=engine)

    with engine.begin() as conn:
        converted = migrate_legacy_borrowed(conn)
    print(f"Converted {converted} old 'borrowed' spend(s) into plain spends.")

    db = SessionLocal()
    this_month = month_start(date.today().year, date.today().month)
    created = 0
    skipped = 0
    try:
        loans = db.query(Emi).all()
        for emi in loans:
            if emi.installments:
                skipped += 1
                continue
            if not emi.last_date:
                emi.last_date = clamp_day(emi.start_month.year, emi.start_month.month, emi.due_day)
            if emi.status is None:
                emi.status = "active"
            sync_installments(db, emi)
            db.flush()
            db.refresh(emi)
            for row in emi.installments:
                if month_start(row.due_date.year, row.due_date.month) < this_month:
                    row.status = "paid"
                    row.paid_on = row.due_date
            created += 1

        tx_created = 0
        tx_skipped = 0
        for tx in db.query(Transaction).all():
            if tx.entries:
                tx_skipped += 1
                continue
            if tx.borrowed is None:
                tx.borrowed = False
            sync_entries(db, tx)
            db.flush()
            db.refresh(tx)
            for row in tx.entries:
                if month_start(row.occurred_on.year, row.occurred_on.month) < this_month:
                    row.status = "paid"
                    row.paid_on = row.occurred_on
            tx_created += 1
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

    print(f"Migrated {created} loan(s) into installment rows. Left {skipped} unchanged (already had rows).")
    print(f"Migrated {tx_created} income/expense series into monthly entries. Left {tx_skipped} unchanged.")
    print("Past months were marked paid; this month and later stay due, so remaining debt matches the old leftover tenure.")


if __name__ == "__main__":
    main()
