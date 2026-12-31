# Aileron

### Your Career. Your Direction. Your Next Opportunity.

Aileron is a local-first, AI-powered career discovery and management platform designed to help job seekers discover relevant opportunities, understand how well they match a role, optimize their resumes, and manage their entire job-search journey in one place.

Instead of manually browsing multiple job portals and tracking applications across spreadsheets, Aileron aims to bring job discovery, resume intelligence, application tracking, and interview preparation together in a unified workspace.

---

## Overview

Finding the right job is more than searching for a job title.

Candidates need to identify relevant companies, discover genuine vacancies, understand job requirements, evaluate their qualifications, prepare tailored resumes, and keep track of applications.

Aileron is designed to simplify this process through automated job discovery, explainable AI-powered matching, resume analysis, and career management tools.

The platform emphasizes:
- Relevant opportunities over irrelevant job volume.
- Verified sources and original job descriptions.
- Explainable resume-to-job matching.
- Privacy-conscious, local AI processing.
- A centralized application management experience.

---

## Key Features

### 1. Intelligent Job Discovery

Discover opportunities from multiple sources, including company career pages, supported Applicant Tracking Systems (ATS), public job feeds, and permitted job discovery sources.

Features include:
- Automated job discovery.
- Company-first vacancy discovery.
- Startup and established-company coverage.
- Technical and non-technical job categories.
- Location-based filtering.
- Fresher and entry-level opportunity classification.
- Duplicate detection.
- Job status and source tracking.
- Original employer application links.

### 2. AI-Powered Job Matching

Evaluate how closely a vacancy matches a candidate's selected resume.

Matching considers:
- Technical skills.
- Required and preferred qualifications.
- Experience requirements.
- Educational background.
- Project and work experience relevance.
- Job responsibilities.
- Location and work preferences.

The goal is to provide transparent matching results rather than an unexplained score.

### 3. Resume Library

Maintain multiple resumes for different career paths.

For example:
- AI/ML Engineer Resume.
- Python Developer Resume.
- Data Analyst Resume.
- Software Engineer Resume.

Each resume can have its own parsed profile, skills, experience, and version history.

### 4. ATS Resume Studio

Create job-specific resume versions using the requirements of individual vacancies.

Planned capabilities include:
- Resume analysis.
- Job description keyword extraction.
- ATS keyword comparison.
- Resume tailoring.
- Skill and experience relevance analysis.
- Missing keyword identification.
- Resume version management.
- PDF and DOCX export.

Aileron is designed to preserve factual accuracy. It should never invent qualifications, skills, projects, certifications, or work experience.

### 5. Saved Jobs

Save interesting vacancies to a dedicated collection.

Features include:
- Persistent saved-job collection.
- Job details and source information.
- Resume matching.
- Access to ATS keyword optimization workflows for saved jobs.

### 6. Application Tracker

Manage the job application journey from discovery to outcome.

Application stages include:

- Saved
- Ready to Apply
- Applied
- Assessment
- Interview Scheduled
- Interview Completed
- Offer
- Rejected
- Withdrawn

Keep application notes, relevant resume versions, dates, and other important information organized.

### 7. Company Intelligence

Explore companies and their career opportunities.

Track:
- Company information.
- Official websites.
- Career pages.
- Supported ATS platforms.
- Available vacancies.
- Company verification status.
- Discovery and scanning history.

### 8. Interview Preparation

Prepare for technical and non-technical interviews with role-specific questions and practice.

Potential preparation areas include:
- Python.
- SQL.
- Machine Learning.
- Deep Learning.
- Data Science.
- Generative AI.
- Backend Development.
- Software Engineering.
- Projects and technical discussions.
- HR and behavioral interviews.

### 9. Local AI Integration

Aileron is designed with local AI processing in mind.

Ollama can be used to run compatible AI models locally for tasks such as resume analysis, semantic matching, and interview preparation.

Benefits:
- Greater control over candidate data.
- Reduced dependency on external AI APIs.
- Local model configuration.
- Potential GPU acceleration.
- CPU fallback where supported.

Actual model availability and hardware performance depend on the local environment.

---

## Application Modes

Aileron supports three job discovery modes:

| Mode | Purpose |
|---|---|
| Technical | Software, AI/ML, data, cloud, DevOps and other technology roles |
| Non-Technical | Business, operations, management, HR, sales and related roles |
| All Jobs | Combines technical and non-technical opportunities |

The classification system should evaluate job responsibilities and descriptions, not just job titles.

---

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | Next.js |
| Language | TypeScript |
| UI | ShadCN UI |
| Backend | Python, FastAPI |
| Database | SQLAlchemy with SQLite support |
| Database migrations | Alembic |
| HTTP requests | HTTPX |
| Web extraction | BeautifulSoup |
| Browser automation | Playwright |
| AI/ML | PyTorch, Sentence Transformers |
| Local AI | Ollama |
| Version control | Git |

The actual enabled components may vary by installation and configuration.

---

## Architecture

Aileron uses a frontend/backend architecture.

```text
                  AILERON
                     |
          +----------+----------+
          |                     |
       Frontend              Backend
       Next.js               FastAPI
          |                     |
          |              +------+------+
          |              |             |
          |          Database      AI Services
          |              |             |
          |          SQLAlchemy     Ollama
          |              |             |
          +--------------+-------------+
                         |
                  Job Discovery
                         |
             +-----------+-----------+
             |           |           |
          Company      ATS       Public Job
          Websites   Platforms     Sources
```

### Frontend

The Next.js frontend provides the user interface for job discovery, resume management, applications, company intelligence, and other career workflows.

### Backend

FastAPI handles authentication, business logic, API requests, job processing, resume operations, and integration with external sources.

### Database

The database stores user information, companies, vacancies, resumes, saved jobs, applications, and related platform data.

### AI Services

Local AI services support semantic matching and other AI-assisted workflows.

---

## Installation and Setup

### Requirements

Before installing Aileron, make sure you have:

- Windows 10 or Windows 11.
- Python compatible with the backend dependencies.
- Node.js and npm.
- Git.
- Ollama, if using local AI functionality.
- Sufficient memory and storage for the selected AI models.

### 1. Clone the Repository

```powershell
git clone <YOUR_REPOSITORY_URL>
cd jobPilot
```

Replace the repository URL with the actual Git repository URL.

### 2. Configure Environment Variables

Create the required environment files using the provided `.env.example` files.

Configure the backend and frontend variables according to their respective requirements.

Typical configuration categories include:

- Database connection.
- Backend API URL.
- Authentication settings.
- Google OAuth credentials.
- GitHub and Microsoft OAuth credentials, if enabled.
- Job discovery search provider credentials.
- Local AI configuration.

Never commit real credentials or secrets to Git.

### 3. Install Dependencies

Install backend dependencies using the project's Python environment and dependency manifest.

Install frontend dependencies from the project root:

```powershell
npm install
```

Use the repository's actual dependency files and setup scripts if they differ.

### 4. Start Aileron

If the repository includes the startup script:

```powershell
.\start.ps1
```

Expected local addresses:

| Service | Address |
|---|---|
| Frontend | http://127.0.0.1:3000 |
| Backend API | http://127.0.0.1:8000 |
| API Documentation | http://127.0.0.1:8000/docs |

If the startup script uses different ports, follow its configuration.

---

## Authentication

Aileron is designed to support:

- Email and password authentication.
- Google Sign-In.
- GitHub Sign-In.
- Microsoft Sign-In.

OAuth providers require their own application registrations and credentials.

Authentication must be configured securely through environment variables. Provider availability depends on completed configuration and integration testing.

---

## Privacy and Security

Privacy is an important part of Aileron's design.

The project aims to:
- Keep candidate profile information under user control.
- Support local AI processing.
- Protect authentication credentials.
- Validate uploaded files.
- Protect API endpoints.
- Avoid exposing sensitive environment variables.
- Use permitted external data sources.
- Avoid fabricating job listings or candidate qualifications.

Users should review external service privacy policies before connecting third-party services.

---

## Project Structure

The application uses a structure similar to:

```text
Aileron/
|
+-- app/
|   +-- (application pages)/
|   +-- components/
|
+-- features/
|   +-- authentication/
|   +-- jobs/
|   +-- resumes/
|   +-- applications/
|   +-- companies/
|
+-- lib/
|   +-- api/
|   +-- utilities/
|
+-- backend/
|   +-- app/
|   +-- models/
|   +-- routers/
|   +-- services/
|   +-- migrations/
|
+-- public/
|
+-- .env.example
+-- .gitignore
+-- package.json
+-- README.md
+-- start.ps1
+-- stop.ps1
```

This is a conceptual structure. Refer to the actual repository for the complete file organization.

---

## Development Roadmap

Aileron's long-term direction includes:

- Expanded verified company discovery.
- Better fresher and entry-level vacancy coverage.
- More ATS integrations.
- Improved job classification and deduplication.
- Explainable semantic job matching.
- Advanced resume tailoring.
- Automated job discovery monitoring.
- Interview simulation with local AI.
- Skill demand analysis.
- Application reminders and notifications.
- Improved company intelligence.

---

## Responsible Job Discovery

Aileron aims to prioritize accurate, genuine, and current opportunities.

It should:
- Preserve original job descriptions.
- Link to official application pages where possible.
- Identify duplicate vacancies.
- Track expired and closed listings.
- Respect source access restrictions.
- Clearly identify uncertain information.
- Never claim that a vacancy is verified without supporting evidence.

Aileron is a job discovery and career management tool. It does not guarantee employment, interviews, or selection.

---

## Contributing

Contributions, suggestions, and bug reports are welcome.

Before contributing:

1. Review the existing project structure.
2. Avoid breaking existing functionality.
3. Test changes before submitting them.
4. Keep credentials and sensitive information out of commits.
5. Document significant changes.

---

## License

Add the project's chosen license here before public distribution.

---

<p align="center">

**AILERON**

*Discover opportunities. Build your future.*

</p>