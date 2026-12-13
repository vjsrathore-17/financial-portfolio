# Khata

Personal finance ledger: EMIs, expenses, income, monthly goals, and a year calendar. One FastAPI process serves the JSON API and the React UI. Currency is INR. Database is Postgres.

## Local

Run Postgres yourself, then copy `.env.example` to `.env` and point `DATABASE_URL` at it.

```bash
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cd backend && uvicorn app.main:app --reload --port 8000
```

```bash
cd frontend
npm install
npm run dev
```

Vite on http://localhost:5173 proxies `/api` to FastAPI.

## Production (Docker)

```bash
docker compose up --build
```

Open http://localhost:8000. The image builds the React app into FastAPI static files so one container serves UI and API.

## Keep existing data (EMI installments)

Do **not** drop tables. From `backend/`, with `.env` pointing at your Postgres:

```bash
python migrate_emis.py
```

That adds missing columns, fills `last_date` from old `remaining_months` when needed, creates EMI installment rows, and turns existing income/expense records into monthly ledger entries. Months before this month are marked paid. It also converts the old "Borrowed" checkbox on spends into plain spends (borrowed money is now its own **Borrowed** activity type). Rows that already exist are left alone.

## Auth

Signup and login set `fp_access` and `fp_refresh` httpOnly cookies (`SameSite=Lax`). Refresh tokens are hashed in Postgres and rotated on use.
