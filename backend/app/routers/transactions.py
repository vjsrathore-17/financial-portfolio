from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import LedgerEntry, Transaction, User
from app.schedule import apply_entry_paid, close_recurring_keep_paid, ensure_recurring_entries, occurrence_key, sync_entries
from app.schemas import LedgerEntryOut, LedgerEntryUpdate, TransactionIn, TransactionOut

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


def covered_months(entries: list[LedgerEntry]) -> set[tuple[int, int]]:
    return {occurrence_key(row.occurred_on) for row in entries if row.status == "paid"}


def visible_entries(tx: Transaction) -> list[LedgerEntry]:
    paid = covered_months(tx.entries)
    return [
        row
        for row in tx.entries
        if not (row.status == "due" and occurrence_key(row.occurred_on) in paid)
    ]


def tx_out(tx: Transaction) -> TransactionOut:
    entries = []
    for row in sorted(visible_entries(tx), key=lambda item: item.occurred_on, reverse=True):
        item = LedgerEntryOut.model_validate(row)
        item.title = tx.title
        item.flow = tx.flow
        item.kind = tx.kind
        entries.append(item)
    return TransactionOut(
        id=tx.id,
        title=tx.title,
        amount=tx.amount,
        flow=tx.flow,
        kind=tx.kind,
        occurred_on=tx.occurred_on,
        end_date=tx.end_date,
        day_of_month=tx.day_of_month,
        due_date=tx.due_date,
        notes=tx.notes,
        emi_id=tx.emi_id,
        entries=entries,
    )


@router.get("", response_model=list[TransactionOut])
def list_transactions(
    flow: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[TransactionOut]:
    ensure_recurring_entries(db, user)
    rows = list(user.transactions)
    if flow:
        if flow == "inflow":
            rows = [tx for tx in rows if tx.flow in {"income", "profit"}]
        else:
            rows = [tx for tx in rows if tx.flow == flow]
    return [tx_out(tx) for tx in sorted(rows, key=lambda tx: tx.occurred_on, reverse=True)]


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TransactionOut:
    if payload.kind == "emi":
        raise HTTPException(status_code=400, detail="Record EMIs under Loans, not Activity")
    data = payload.model_dump()
    if data["kind"] == "recurring":
        data["day_of_month"] = min(28, data["occurred_on"].day)
    tx = Transaction(user_id=user.id, **data)
    db.add(tx)
    db.flush()
    sync_entries(db, tx)
    db.commit()
    db.refresh(tx)
    return tx_out(tx)


def _owned_tx(db: Session, user: User, tx_id: UUID) -> Transaction:
    tx = db.get(Transaction, tx_id)
    if not tx or tx.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found")
    return tx


@router.put("/{tx_id}", response_model=TransactionOut)
def update_transaction(
    tx_id: UUID,
    payload: TransactionIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TransactionOut:
    tx = _owned_tx(db, user, tx_id)
    if payload.kind == "emi":
        raise HTTPException(status_code=400, detail="Record EMIs under Loans, not Activity")
    data = payload.model_dump()
    if data["kind"] == "recurring":
        data["day_of_month"] = min(28, data["occurred_on"].day)
    for key, value in data.items():
        setattr(tx, key, value)
    sync_entries(db, tx)
    db.commit()
    db.refresh(tx)
    return tx_out(tx)


@router.delete("/{tx_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    tx_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    tx = _owned_tx(db, user, tx_id)
    if tx.kind == "recurring":
        close_recurring_keep_paid(db, tx)
    else:
        db.delete(tx)
    db.commit()


@router.patch("/{tx_id}/entries/{entry_id}", response_model=LedgerEntryOut)
def update_entry(
    tx_id: UUID,
    entry_id: UUID,
    payload: LedgerEntryUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> LedgerEntryOut:
    tx = _owned_tx(db, user, tx_id)
    row = db.get(LedgerEntry, entry_id)
    if not row or row.transaction_id != tx.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("status") == "paid":
        row = apply_entry_paid(tx, row, data.get("paid_on") or date.today())
        data.pop("status", None)
        data.pop("paid_on", None)
    elif data.get("status") == "due":
        row.paid_on = None
    for key, value in data.items():
        setattr(row, key, value)
    if row.status == "paid":
        due_month = occurrence_key(row.occurred_on)
        for other in list(tx.entries):
            if other.id == row.id or other.status != "due":
                continue
            if occurrence_key(other.occurred_on) == due_month:
                db.delete(other)
    db.commit()
    db.refresh(row)
    out = LedgerEntryOut.model_validate(row)
    out.title = tx.title
    out.flow = tx.flow
    out.kind = tx.kind
    return out
