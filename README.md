# VQ HRM Lite

Built by [VisionQuantech](https://visionquantech.com) — AI agents, apps & tools for small businesses.

A simple, offline-first HRM for small teams. Single-page web app — **no backend, no accounts, no per-seat fees**. All data stays in your browser (localStorage).

Modeled on BambooHR (one employee record as the system of record) with Gusto-style inline explanations on every form.

## Features

- **Employee directory** — one profile per person (contact, role, dept, join date, salary, status, notes). Search + department/status filters, full profile view with leave balances.
- **Attendance** — daily marking (Present / Absent / Half-day / Leave / Holiday) with one-click "mark all present", plus a monthly grid per employee (click a day to cycle statuses). Future dates can't be marked.
- **Leave management** — CL/SL/PL with annual quotas (custom types supported), per-employee balances, request → approve/reject inbox. Approving a request automatically stamps paid-leave days into attendance. "Who's out" calendar.
- **Payroll** — monthly salary sheet derived purely from attendance:
  `net pay = monthly salary − (daily rate × LOP days)`, where daily rate = salary ÷ working days. Half days = 0.5 LOP, approved leave is fully paid, unmarked past working days count as absent, weekly offs never counted.
- **Payslips** — per-employee payslip view with browser print (print CSS isolates the payslip; save as PDF from the print dialog).
- **Reports** — one-click CSV exports: attendance summary, leave balances, salary register, headcount.
- **Settings** — company name, currency symbol, weekly-off day; JSON backup export/import; demo data loader; full reset.

## Run it

Any static server works (it must be served over http, not `file://`, for the cleanest behavior):

```bash
cd hrm-lite
python3 -m http.server 8080
# open http://localhost:8080
```

Or just double-click `index.html` — everything is local files, no build step.

## Try the full loop in 2 minutes

1. **Settings → Load demo data** (5 sample employees + recent attendance + leave examples).
2. **Attendance** — mark today, or use "Mark all present".
3. **Leave** — apply for leave for someone, then Approve it in the inbox (watch attendance fill with paid-leave days).
4. **Payroll** — pick the current month, see net pay computed from attendance, open a **Payslip**, hit **Print**.
5. **Reports** — download the CSVs.

## Files

- `index.html` — page structure (7 tabs + modals + print area)
- `styles.css` — card UI + print stylesheet
- `core.js` — all business logic (employees, attendance, leave, payroll, CSV). Framework-free, also loads in Node for testing.
- `app.js` — DOM rendering + event wiring
- `tests/selftest.js` — Node test suite against `core.js`

## Tech notes

- Persistence: single `vqhrm_v1` key in localStorage.
- Leave approval writes `L` codes into the attendance map — payroll then reads one source of truth.
- Documents on a profile are reference-only in v1 (name + date recorded).

## Roadmap (out of scope for v1)

Recruitment/ATS, performance reviews, PF/ESI/TDS filings, benefits admin, integrations, mobile apps.