from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.finance import emi_months_left, money, remaining_debt_for
from app.models import Emi, EmiInstallment, User
from app.schedule import apply_installment_paid, foreclose_loan, sync_installments
from app.schemas import EmiDetailOut, EmiIn, EmiOut, ForecloseIn, InstallmentOut, InstallmentUpdate

router = APIRouter(prefix="/api/emis", tags=["emis"])


def emi_out(emi: Emi) -> EmiOut:
    return EmiOut(
        id=emi.id,
        title=emi.title,
        monthly_amount=money(emi.monthly_amount),
        months_left=emi_months_left(emi),
        remaining_debt=remaining_debt_for(emi),
        due_day=emi.due_day,
        start_month=emi.start_month,
        last_date=emi.last_date,
        notes=emi.notes,
        is_active=emi.is_active,
        status=emi.status,
        settlement_amount=emi.settlement_amount,
        foreclosed_on=emi.foreclosed_on,
    )


def emi_detail(emi: Emi) -> EmiDetailOut:
    rows = sorted(emi.installments, key=lambda row: (row.due_date, row.kind))
    return EmiDetailOut(
        **emi_out(emi).model_dump(),
        installments=[InstallmentOut.model_validate(row) for row in rows],
    )


def _owned_emi(db: Session, user: User, emi_id: UUID) -> Emi:
    emi = db.get(Emi, emi_id)
    if not emi or emi.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="EMI not found")
    return emi


def _owned_installment(db: Session, user: User, installment_id: UUID) -> EmiInstallment:
    row = db.get(EmiInstallment, installment_id)
    if not row or row.emi.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Installment not found")
    return row


@router.get("", response_model=list[EmiOut])
def list_emis(user: User = Depends(get_current_user)) -> list[EmiOut]:
    return [emi_out(emi) for emi in sorted(user.emis, key=lambda e: e.created_at, reverse=True)]


@router.post("", response_model=EmiOut, status_code=status.HTTP_201_CREATED)
def create_emi(
    payload: EmiIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> EmiOut:
    emi = Emi(user_id=user.id, **payload.model_dump())
    db.add(emi)
    db.flush()
    sync_installments(db, emi)
    db.commit()
    db.refresh(emi)
    return emi_out(emi)


@router.get("/{emi_id}", response_model=EmiDetailOut)
def get_emi(
    emi_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> EmiDetailOut:
    return emi_detail(_owned_emi(db, user, emi_id))


@router.put("/{emi_id}", response_model=EmiOut)
def update_emi(
    emi_id: UUID,
    payload: EmiIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> EmiOut:
    emi = _owned_emi(db, user, emi_id)
    if emi.status == "foreclosed":
        raise HTTPException(status_code=400, detail="Foreclosed loans cannot be rescheduled")
    for key, value in payload.model_dump().items():
        setattr(emi, key, value)
    sync_installments(db, emi)
    db.commit()
    db.refresh(emi)
    return emi_out(emi)


@router.delete("/{emi_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_emi(
    emi_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    emi = _owned_emi(db, user, emi_id)
    db.delete(emi)
    db.commit()


@router.post("/{emi_id}/foreclose", response_model=EmiDetailOut)
def foreclose(
    emi_id: UUID,
    payload: ForecloseIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> EmiDetailOut:
    emi = _owned_emi(db, user, emi_id)
    if emi.status == "foreclosed":
        raise HTTPException(status_code=400, detail="Loan is already foreclosed")
    foreclose_loan(db, emi, payload.settlement_amount, payload.settled_on, payload.notes)
    db.commit()
    db.refresh(emi)
    return emi_detail(emi)


@router.patch("/{emi_id}/installments/{installment_id}", response_model=InstallmentOut)
def update_installment(
    emi_id: UUID,
    installment_id: UUID,
    payload: InstallmentUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> InstallmentOut:
    _owned_emi(db, user, emi_id)
    row = _owned_installment(db, user, installment_id)
    if row.emi_id != emi_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Installment not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("status") == "paid":
        row = apply_installment_paid(row.emi, row, data.get("paid_on") or date.today())
        data.pop("status", None)
        data.pop("paid_on", None)
    elif data.get("status") == "due":
        row.paid_on = None
    for key, value in data.items():
        setattr(row, key, value)
    db.commit()
    db.refresh(row)
    return InstallmentOut.model_validate(row)
