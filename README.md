# JobPilot

JobPilot is a local-first job discovery workspace with FastAPI, persistent SQL storage, public ATS connectors, a background scheduler, and a Next.js dashboard. The existing SQLite database contains a verified Sarvam AI board and live Ashby postings; startup and migrations preserve those records.

## Requirements

- Windows 10/11
- Node.js 20+
- Python 3.11+
- Docker Desktop (recommended for PostgreSQL; SQLite is used if Docker is unavailable)
- Ollama is optional; AI calls remain on the local machine

## Install and start

1. Install Node.js and Python, and start Docker Desktop.
2. Open PowerShell in this folder and run `Set-ExecutionPolicy -Scope Process Bypass`, then `./start.ps1`.
3. Open the URL printed by the launcher (normally http://127.0.0.1:3000; it selects 3010 if 3000 is already occupied). API docs are at http://127.0.0.1:8002/docs.
4. Configure a company in the Companies page or POST `/api/companies`, for example `{"name":"Example","careers_url":"https://boards.greenhouse.io/example","ats":"greenhouse"}`. Redirect/host evidence is recorded. Third party ATS pages may remain `needs_review`; HTTP success alone is not proof of company ownership.
5. Use **Scan Company for Jobs** on Companies or POST `/api/companies/{id}/scan`; POST `/api/scan` scans all verified boards. The scan reports fetched, new, updated, closed, retries and per-company failures. Jobs retain their official application URLs.

Without Docker the backend uses local SQLite. Copy `.env.example` to `.env` to configure `DATABASE_URL`, Ollama, or a permitted company-search provider. The launcher uses a project virtual environment at `backend/.venv-repair` and binds the API to localhost port 8002.

## Local AI

Install Ollama from https://ollama.com/download/windows, then pull a model that fits your hardware (for example `ollama pull llama3.2:3b`). Optionally set `OLLAMA_MODEL=llama3.2:3b` in `.env`; if omitted, JobPilot selects the first locally installed Ollama model. Check `/api/ai/status`. The backend never routes candidate data to a hosted AI provider. Model generation is available through `/api/ai/generate` and reports an actionable error if Ollama is absent.

## Data and operations

- Resume extraction: `POST /api/resumes` as multipart field `file` (PDF/DOCX, 10 MB max). Candidate name, contact and detected skills are saved as editable profile values; user review is still required.
- Candidate profile: `GET/PUT /api/profile`. Match explanations: `GET /api/matches`. Job-specific DOCX and PDF exports: `GET /api/jobs/{id}/resume.docx` and `.pdf`. Draft cover letter: `POST /api/jobs/{id}/cover-letter`.
- Company search: set `COMPANY_SEARCH_URL` and `COMPANY_SEARCH_KEY` for a permitted JSON search API, or set `BING_SEARCH_KEY` to use Bing Web Search v7. The Discover Jobs and Settings pages show provider state and setup instructions. Without credentials, discovery reports that it is unavailable; no company names or career URLs are fabricated. Search results are stored as `discovered` and require an official-source ownership review before scans.
- Applications: `POST /api/applications` with `job_id`, optional `status` and `notes`.
- Diagnostics: `GET /api/discovery/health`; job listings: `GET /api/jobs`; company records: `GET /api/companies`; scan history: `GET /api/scan-runs`.
- Global discovery plus ingestion: `POST /api/discovery/run`. Daily scan is scheduled at 6 AM Asia/Kolkata with hourly missed-scan recovery and startup recovery; it does not depend on a browser tab.
- Stop local processes with `./stop.ps1`; backup/restore using `./backup.ps1` and `./restore.ps1 -Backup <file>`.
- `install.ps1` registers a per-user Task Scheduler logon task so the API monitor starts at Windows sign-in. Remove it with `Unregister-ScheduledTask -TaskName 'JobPilot local services' -Confirm:$false`.
- The additive Alembic migration `0005_discovery_health` stores employment/workplace/posting metadata and scan fetched/updated/closed/retry counts.

## Verification performed

- `npm install` completed and `npm run build` passed for the Next.js production build.
- Python source compilation passed and Alembic revisions `0001`–`0004` applied successfully against SQLite.
- `pytest backend/tests -q` (from `backend`): **8 passed**. Coverage includes normalized fingerprints, deduplication, updates, ATS link detection, matching, resume parsing/exports, cover letters, and missed-scan recovery.
- Live HTTP checks passed for the API health/database endpoint and the website (HTTP 200) after launching `start.ps1`.
- A non-sensitive prompt succeeded through local Ollama using installed model `qwen2.5:3b`.
- Read-only live checks of public Stripe Greenhouse, Palantir Lever, and Ashby Ashby job feeds returned 726, 315, and 58 postings in one run (counts vary). The in-memory persistence integration saved 962 unique postings across those feeds and verified that a repeat scan left the count unchanged.
- Against the preserved workspace database, a live scan of verified Sarvam AI Ashby fetched **47**, added **0**, updated **47** (metadata/normalization refresh), closed **0**, and reported **0 errors**. The Jobs API and browser both showed **47 active jobs** after the scan.
- Company discovery provider is not configured in this environment. The UI reports this clearly and provides `.env` setup instructions; global discovery still scans existing verified sources. No Greenhouse/Lever/Ashby sample-board jobs were inserted into the user's database.
- PostgreSQL was not tested because Docker was unavailable. The running app used SQLite.

## Current scope and limitations

Implemented: job/company/application/candidate/settings/scan persistence, PDF/DOCX extraction, Greenhouse/Lever/Ashby public board ingestion, board URL detection from official careers links, posting metadata, in-place updates, deduplication, stale-posting closure, company/global scans, detailed scan history, diagnostic health, scheduled retry/recovery, configurable search-provider setup, and searchable/filterable job listings with match scores and save actions.

Workday's public CXS job endpoint is implemented for public `myworkdayjobs.com` boards but was not tested against a real Workday tenant in this run. Oracle Recruiting and SAP SuccessFactors do not have a stable, unauthenticated cross-tenant public job-board API; the scanner reports these as unsupported unless an employer exposes an authorized public feed. Automatic company discovery still requires the user's provider key. Matching remains deterministic skills and location overlap.
