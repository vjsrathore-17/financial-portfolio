from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import Emi, User
from app.schedule import sync_installments
from app.schemas import OnboardingIn, ProfileUpdate, UserOut

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.patch("", response_model=UserOut)
def update_profile(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> User:
    if payload.name is not None:
        user.name = payload.name.strip()
    if payload.starting_balance is not None:
        user.starting_balance = payload.starting_balance
    if payload.onboarding_complete is not None:
        user.onboarding_complete = payload.onboarding_complete
    db.commit()
    db.refresh(user)
    return user


@router.post("/onboarding", response_model=UserOut)
def complete_onboarding(
    payload: OnboardingIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> User:
    user.starting_balance = payload.starting_balance
    for emi in user.emis:
        db.delete(emi)
    db.flush()
    for item in payload.emis:
        emi = Emi(
            user_id=user.id,
            title=item.title.strip(),
            monthly_amount=item.monthly_amount,
            due_day=item.due_day,
            start_month=item.start_month,
            last_date=item.last_date,
            notes=item.notes,
            is_active=item.is_active,
        )
        db.add(emi)
        db.flush()
        sync_installments(db, emi)
    user.onboarding_complete = True
    db.commit()
    db.refresh(user)
    return user
