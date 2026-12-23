# JalRakshak — Smart Water Monitoring and Conservation Platform

> **Tagline:** *Every Drop Counts – Save Water, Secure Tomorrow.*  
> **Event:** FutureX 2026 IDEATHON  
> **Theme:** Water Conservation & Resource Management  
> **Team:** Team Byte Coders

---

## 1. Project Introduction

**JalRakshak** is a full-stack, **100% non-AI**, rule-based web platform designed to help schools, colleges, residential societies, offices, hospitals, and municipal or commercial buildings monitor water consumption, identify unusual spikes or possible leakage patterns early, and promote accountable water conservation practices.

Rather than relying on expensive hardware sensors or opaque AI/ML models, JalRakshak delivers immediate operational value using structured water meter tracking, deterministic mathematical calculations, transparent conservation scoring, and clean role-based workflows—while remaining architecturally ready for future IoT smart meter integration.

---

## 2. Problem Statement

Across institutional campuses and multi-unit buildings, freshwater wastage often goes undetected for weeks due to:
- Fragmented paper registers or unorganized spreadsheets for meter readings.
- Lack of per-building daily consumption thresholds and staff ownership.
- Delayed detection of overflowing overhead tanks, dripping valves, or continuous overnight flow.
- Absence of transparent, standardized conservation metrics to benchmark buildings.

---

## 3. Objectives

1. Centralize building, water meter, and daily reading records in a relational SQLite database.
2. Compute exact water consumption from cumulative (`Current - Previous`) and direct water meters across Litres (`L`) and Kilolitres (`kL`).
3. Automatically detect high daily usage, sudden consumption spikes, consecutive over-limit patterns (possible leakage indicators), and missing reading schedules using deterministic, configurable rules.
4. Provide a transparent, formula-driven **0–100 Water Conservation Score** without machine learning.
5. Enforce strict backend Role-Based Access Control (RBAC) separating **Administrators** and **Staff**.
6. Enable bulk CSV/Excel reading imports with row-wise validation and audit-ready CSV/printable reports.

---

## 4. Proposed Solution & Non-AI Architecture

JalRakshak separates responsibilities cleanly between a React + Vite frontend and a FastAPI + SQLAlchemy backend:

```
┌──────────────────────────────────────────────────────────┐
│  React 18 + Vite + Tailwind CSS + Recharts + Axios       │
│  (Landing, Auth, Dashboards, CRUD, Import, Reports)      │
└──────────────────────────┬───────────────────────────────┘
                           │ REST JSON / Bearer JWT
┌──────────────────────────▼───────────────────────────────┐
│  FastAPI Backend (Python)                                │
│  ├── Auth & RBAC (PBKDF2-HMAC-SHA256 + PyJWT)            │
│  ├── Readings Service (Cumulative Delta & Reset Rules)   │
│  ├── Alert Engine (Deterministic Threshold Rules)        │
│  ├── Conservation Scorer (Transparent 0–100 Formula)     │
│  ├── Importer (CSV & XLSX Row-Wise Validator)            │
│  └── Reports & CSV Exporter                              │
└──────────────────────────┬───────────────────────────────┘
                           │ SQLAlchemy ORM
┌──────────────────────────▼───────────────────────────────┐
│  SQLite Database (8 Normalized Relational Tables)        │
└──────────────────────────────────────────────────────────┘
```

---

## 5. Key Features

- **Landing Page:** Hero section ("Every Drop Counts"), problem statement, 4-step workflow, feature highlights, environmental impact, and UN **SDG 6 (Clean Water and Sanitation)** alignment.
- **Authentication & RBAC:** Secure PBKDF2-HMAC-SHA256 password hashing (600,000 iterations), JWT bearer tokens, protected API routes, and Admin vs. Staff isolation.
- **Admin & Staff Dashboards:** Real-time database KPIs (today's consumption, monthly consumption, monitored buildings, meters, active alerts, conservation score) and interactive Recharts visualizations.
- **Building & Water Meter Management:** Full CRUD, staff assignment, daily usage limits, cumulative/direct meter types, `L`/`kL` unit conversion, and meter history.
- **Water Readings & Bulk Import:** Chronological cumulative calculation (`Current - Previous`), admin-only meter reset handling, edit/delete recalculation, and `.csv` / `.xlsx` bulk upload with downloadable template and row-wise error reporting.
- **Rule-Based Alert System:**
  - `high_usage`: Daily consumption exceeds building's daily limit.
  - `sudden_increase`: Latest day exceeds prior 7-day average by configurable percentage.
  - `possible_leakage`: Consecutive days above daily limit (clearly documented as a pattern indicator, not a confirmed physical leak).
  - `missing_readings`: Active meter has no reading for configurable days.
  - Automatic duplicate prevention for unresolved conditions + Acknowledge / Resolve workflow.
- **Water Conservation Score (0–100):**
  - **40 pts** — Daily Limit Compliance
  - **25 pts** — Period-over-Period Reduction (7-day vs prior 7-day)
  - **20 pts** — Timely Meter Readings (14-day logging coverage)
  - **15 pts** — Alert Hygiene (deductions for unresolved alerts)
  - Handles insufficient data safely without generating misleading scores.
- **Reports & Analytics:** Daily, weekly, and monthly views, building-wise and meter-wise summaries, Recharts line/bar/pie charts, CSV download, and print-friendly layout.
- **Water-Saving Tips & Settings:** Categorized practical tips with deterministic daily rotation, plus user profile, password change, and admin threshold configuration.

---

## 6. Technology Stack

- **Frontend:** React 18, Vite, Tailwind CSS, JavaScript, React Router v6, Axios, Recharts, Lucide React
- **Backend:** Python 3, FastAPI, Uvicorn, SQLAlchemy 2.x, Pydantic v2, PyJWT, OpenPyXL, python-dotenv
- **Database:** SQLite (with foreign-key constraints enabled)
- **Testing:** Pytest + FastAPI TestClient (`httpx`)

---

## 7. Database Design

The SQLite database contains 8 relational tables:

1. `users` — User accounts, PBKDF2 password hashes, role (`admin` | `staff`), active state.
2. `buildings` — Name, address, building type, floors, `assigned_staff_id` (FK), `daily_usage_limit` (Litres).
3. `water_meters` — Unique `meter_number`, `meter_name`, `building_id` (FK), `installation_date`, `meter_type` (`Cumulative` | `Direct`), `unit` (`L` | `kL`), `status`.
4. `water_readings` — `meter_id` (FK), `reading_value`, `consumption` (canonical Litres), `reading_date` (unique per meter+date), `remarks`, `is_reset`, `recorded_by` (FK).
5. `alerts` — `building_id` (FK), `meter_id` (FK nullable), `alert_type`, `severity`, `description`, `status` (`New` | `Acknowledged` | `Resolved`), `resolution_notes`, timestamps.
6. `conservation_scores` — `building_id` (FK), `score` (0–100), JSON `score_breakdown`, `calculation_date`.
7. `water_saving_tips` — `title`, `description`, `category`.
8. `application_settings` — `setting_key` (unique), `setting_value`, `updated_at`.

---

## 8. Folder Structure

```
Jal-Rakshak/
├── .env.example
├── .gitignore
├── readme.md
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── auth.py
│   │   ├── dependencies.py
│   │   ├── init_db.py
│   │   ├── seed.py
│   │   ├── services/
│   │   │   ├── alerts.py
│   │   │   ├── conservation.py
│   │   │   ├── importer.py
│   │   │   ├── readings.py
│   │   │   └── reports.py
│   │   └── routers/
│   │       ├── alerts.py
│   │       ├── auth.py
│   │       ├── buildings.py
│   │       ├── conservation.py
│   │       ├── dashboard.py
│   │       ├── meters.py
│   │       ├── readings.py
│   │       ├── reports.py
│   │       ├── settings.py
│   │       ├── tips.py
│   │       └── users.py
│   └── tests/
│       ├── conftest.py
│       ├── test_auth.py
│       ├── test_buildings_meters.py
│       ├── test_readings_import.py
│       ├── test_alerts_conservation.py
│       └── test_reports_tips_settings.py
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── index.css
        ├── api/client.js
        ├── context/
        │   ├── AuthContext.jsx
        │   └── ToastContext.jsx
        ├── utils/format.js
        ├── components/
        └── pages/
```

---

## 9. Setup & Installation Instructions

### Step 1: Configure Environment Variables

Copy the example environment files and set your own secret key and admin credentials:

**Backend (`backend/.env`):**
```bash
cp backend/.env.example backend/.env
```
Edit `backend/.env`:
- Set a strong random `SECRET_KEY`.
- Set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` for initial admin provisioning.

**Frontend (`frontend/.env`):**
```bash
cp frontend/.env.example frontend/.env
```

### Step 2: Backend Setup

```bash
cd backend
python -m venv venv
# Windows PowerShell:
.\venv\Scripts\Activate.ps1
# Linux/macOS:
# source venv/bin/activate

pip install -r requirements.txt
```

### Step 3: Database Initialization & Demo Data

Initialize database tables and default settings:
```bash
python -m app.init_db
```
Or prompt interactively for the initial admin password:
```bash
python -m app.init_db --interactive
```

To populate 35 days of realistic **DEMO DATA** (6 buildings, 8 meters, 280+ readings, rule-generated alerts, conservation scores, and tips):
```bash
python -m app.seed --reset
```
> You can optionally pass `--admin-password` and `--staff-password` or configure `INITIAL_ADMIN_PASSWORD` and `DEMO_STAFF_PASSWORD` in `backend/.env`.

### Step 4: Frontend Setup

```bash
cd frontend
npm install
```

---

## 10. Running the Application

Start the **Backend** (from `backend/`):
```bash
uvicorn app.main:app --reload --port 8000
```
Interactive Swagger API Docs will be available at: `http://localhost:8000/docs`

Start the **Frontend** (from `frontend/`):
```bash
npm run dev
```
Open the web app at: `http://localhost:5173`

---

## 11. API Endpoints Overview

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/profile`, `PUT /api/auth/password`
- **Users (Admin):** `GET /api/users`, `POST /api/users`, `PUT /api/users/{id}`, `DELETE /api/users/{id}`
- **Buildings:** `GET /api/buildings`, `POST /api/buildings`, `GET /api/buildings/{id}`, `PUT /api/buildings/{id}`, `DELETE /api/buildings/{id}`
- **Meters:** `GET /api/meters`, `POST /api/meters`, `GET /api/meters/{id}`, `PUT /api/meters/{id}`, `DELETE /api/meters/{id}`
- **Readings:** `GET /api/readings`, `POST /api/readings`, `PUT /api/readings/{id}`, `DELETE /api/readings/{id}`, `POST /api/readings/import`, `GET /api/readings/import/template`
- **Alerts:** `GET /api/alerts`, `POST /api/alerts/evaluate`, `PUT /api/alerts/{id}/acknowledge`, `PUT /api/alerts/{id}/resolve`
- **Dashboard:** `GET /api/dashboard/summary`, `GET /api/dashboard/consumption-trends`, `GET /api/dashboard/building-comparison`
- **Conservation:** `GET /api/conservation/scores`, `GET /api/conservation/scores/{building_id}`
- **Reports:** `GET /api/reports/daily`, `GET /api/reports/weekly`, `GET /api/reports/monthly`, `GET /api/reports/export`
- **Tips & Settings:** `GET/POST/PUT/DELETE /api/tips`, `GET /api/tips/featured`, `GET/PUT /api/settings`

---

## 12. Testing

Run the complete backend test suite (covering Auth, RBAC, CRUD, cumulative calculations, resets, CSV/XLSX imports, rule-based alerts, conservation scoring, reports, tips, and settings):

```bash
cd backend
pytest -v
```

Verify the frontend production build:
```bash
cd frontend
npm run build
```

---

## 13. Future Scope

- Integration with IoT-enabled ultrasonic and electromagnetic smart water meters via MQTT/REST ingestion.
- Automated interval telemetry sync replacing manual morning meter entries.
- Hardware pressure/flow-sensor correlation for pinpointing physical pipe leaks.
- Dedicated mobile companion app for field technicians.
- Municipal water supply network integration.

---

## 14. Team Details

- **Team Name:** Team Byte Coders
- **Event:** FutureX 2026 IDEATHON
- **Category:** Water Conservation & Resource Management
- **Tagline:** *Every Drop Counts – Save Water, Secure Tomorrow.*
#   j a l 
 
 #   j a l 
 
 
jal devta ki jai ho
jai ho


