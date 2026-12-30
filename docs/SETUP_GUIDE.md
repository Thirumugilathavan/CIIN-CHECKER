# Windows Developer Setup Guide

Complete step-by-step setup instructions for running the **CIN & LLPIN Checker** locally on Windows (PowerShell).

---

## 1. Prerequisites

Ensure the following tools are installed:

1. **Python 3.10+** (`python --version`)
2. **Node.js 20+** and **npm** (`node -v`, `npm -v`)
3. **PostgreSQL 14+** (with `psql` or pgAdmin)

---

## 2. Create the PostgreSQL Database

Open `psql` (or pgAdmin) as a PostgreSQL superuser and create the database:

```sql
CREATE DATABASE cin_checker;
```

Or from PowerShell:

```powershell
createdb -U postgres cin_checker
```

---

## 3. Configure and Start the Flask Backend

```powershell
cd backend

# Create and activate Python virtual environment
python -m venv venv
.\venv\Scripts\activate

# Install backend dependencies
pip install -r requirements.txt

# Create environment configuration
Copy-Item .env.example .env
```

Edit `backend\.env` with your real PostgreSQL credentials and a strong random `SECRET_KEY`:

```env
SECRET_KEY=replace_with_a_long_random_secret_key
DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/cin_checker
FRONTEND_URL=http://localhost:5173
FLASK_ENV=development
```

Apply database migrations and start Flask:

```powershell
$env:FLASK_APP = "run.py"
flask db upgrade
python run.py
```

The backend API will listen on `http://localhost:5000`. Verify health by opening `http://localhost:5000/api/v1/health`.

---

## 4. Configure and Start the React Frontend

Open a second PowerShell terminal:

```powershell
cd frontend

# Install npm dependencies
npm install

# Create frontend environment configuration
Copy-Item .env.example .env

# Start Vite development server
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## 5. Run Automated Tests & Production Build

### Backend Tests (Pytest)

```powershell
cd backend
.\venv\Scripts\pytest -v
```

### Frontend Tests, Lint & Build

```powershell
cd frontend
npm test
npm run lint
npm run build
```
