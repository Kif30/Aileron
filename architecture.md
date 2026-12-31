# Aileron — System Architecture

**Document Type:** Technical Architecture  
**Project:** Aileron  
**Version:** 1.0  
**Architecture Style:** Modular Monolith with Background Processing  
**Primary Deployment:** Local Windows Environment  
**Frontend:** Next.js  
**Backend:** FastAPI  

---

# 1. Introduction

## 1.1 Purpose

Aileron is a local-first, AI-powered job discovery and career management platform.

Its architecture is designed to bring together multiple career-related capabilities:

- Automated job discovery.
- Company discovery and intelligence.
- Job classification and filtering.
- Resume parsing and management.
- AI-powered job matching.
- ATS resume optimization.
- Saved jobs.
- Application tracking.
- Interview preparation.
- Local AI processing.
- Background job monitoring.

This document describes the major components, their responsibilities, communication patterns, data flows, and architectural decisions.

## 1.2 Architectural Goals

The system should prioritize:

1. **Modularity:** Features should be independently maintainable.
2. **Scalability:** Discovery and processing should support increasing numbers of companies and vacancies.
3. **Reliability:** Background operations should recover from failures without corrupting data.
4. **Privacy:** Candidate information should remain under user control, with local AI processing preferred.
5. **Explainability:** Job matching and classification decisions should be understandable.
6. **Maintainability:** Clear separation between API routes, business logic, data access and integrations.
7. **Data integrity:** Jobs, resumes, applications and user accounts must retain consistent relationships.
8. **Extensibility:** New ATS integrations and AI models should be added without rewriting the entire application.

---

# 2. High-Level Architecture

Aileron follows a modular monolithic architecture.

The frontend and backend are separate applications, while backend business capabilities are organized into independent modules.

<escape>```</escape>
                         AILERON PLATFORM
                                |
              +-----------------+-----------------+
              |                                   |
         FRONTEND                            BACKEND
          Next.js                             FastAPI
              |                                   |
      +-------+-------+               +-----------+-----------+
      |       |       |               |           |           |
     UI    State    API Client      Routers    Services    Workers
      |       |       |               |           |           |
      +-------+-------+               +-----------+-----------+
              |                                   |
              +--------------- API --------------+
                                                  |
                            +---------------------+------------------+
                            |                     |                  |
                         Database              AI Engine        Integrations
                            |                     |                  |
                         SQLite               Ollama             ATS APIs
                         SQLAlchemy           Embeddings         Career Sites
                         Alembic              NLP                Job Sources
                            |
                       Persistent Data
<escape>```</escape>

## 2.1 Main Layers

| Layer | Responsibility |
|---|---|
| Presentation | User interface and interaction |
| API | HTTP endpoints and request validation |
| Business Logic | Core application operations |
| Discovery | Company and job collection |
| AI Intelligence | Semantic matching and AI-assisted analysis |
| Data Access | Database operations and transactions |
| Persistence | Long-term storage |
| Background Processing | Scheduled scans and asynchronous tasks |
| Integration | External ATS and job sources |

---

# 3. Technology Stack

## 3.1 Frontend

| Technology | Responsibility |
|---|---|
| Next.js | Application framework |
| React | Component-based interface |
| TypeScript | Type safety |
| ShadCN UI | UI components |
| Tailwind CSS | Styling |
| Fetch / API Client | Backend communication |

### Frontend responsibilities

- Render application pages.
- Handle user interactions.
- Manage authentication state.
- Display jobs and company information.
- Manage resume workflows.
- Display matching results.
- Manage application tracking.
- Handle loading, empty and error states.
- Communicate with the FastAPI backend.

The frontend must not independently implement business rules that belong to the backend.

## 3.2 Backend

| Technology | Responsibility |
|---|---|
| Python | Main backend language |
| FastAPI | REST API framework |
| SQLAlchemy | ORM and database access |
| Alembic | Database migrations |
| Pydantic | Data validation |
| HTTPX | HTTP communication |
| BeautifulSoup | HTML extraction |
| Playwright | Browser-based extraction where permitted |

### Backend responsibilities

- Authentication.
- User and profile management.
- Resume processing.
- Job discovery.
- Job normalization.
- Job matching.
- Application management.
- Company management.
- AI service orchestration.
- External integrations.
- Background task coordination.

## 3.3 AI and Machine Learning

| Technology | Responsibility |
|---|---|
| Ollama | Local language model inference |
| PyTorch | Model execution |
| Sentence Transformers | Semantic embeddings |
| Scikit-learn | Traditional ML utilities |
| NLP processing | Text extraction and analysis |

Model selection should remain configurable.

---

# 4. Frontend Architecture

## 4.1 Application Structure

The frontend is located at the project root.

Conceptual organization:

<escape>```text</escape>
app/
├── layout.tsx
├── page.tsx
├── login/
├── signup/
├── dashboard/
├── discover/
├── matches/
├── saved-jobs/
├── applications/
├── companies/
├── resumes/
├── interview-preparation/
├── skill-intelligence/
├── notifications/
└── settings/

features/
├── authentication/
├── jobs/
├── companies/
├── resumes/
├── applications/
├── matching/
├── interviews/
└── notifications/

lib/
├── api/
│   ├── client.ts
│   └── endpoints.ts
├── auth/
├── utilities/
└── validation/
<escape>```</escape>

This is a logical organization; the actual directory structure should be maintained when implementing changes.

## 4.2 Frontend Modules

### Authentication Module

Responsible for:
- Login.
- Registration.
- Google OAuth.
- GitHub OAuth.
- Microsoft OAuth.
- Session initialization.
- Logout.
- Protected routes.

### Job Discovery Module

Responsible for:
- Job listings.
- Search.
- Filtering.
- Sorting.
- Job details.
- Technical and non-technical modes.
- Saved-job interactions.

### Resume Module

Responsible for:
- Resume uploads.
- Resume library.
- Resume profile display.
- Resume editing.
- Version history.
- Export interfaces.

### Application Module

Responsible for:
- Application status.
- Application history.
- Kanban board.
- Application notes.
- Interview dates.
- Associated resume versions.

## 4.3 API Communication

All backend requests should go through a centralized API client.

The API client should handle:
- Base URL configuration.
- Authentication credentials.
- Request serialization.
- Response parsing.
- Error handling.
- Session expiration.
- Token refresh, if the chosen authentication strategy uses it.

Individual components should not independently construct backend URLs.

---

# 5. Backend Architecture

## 5.1 Logical Backend Structure

<escape>```text</escape>
backend/
├── app/
│   ├── main.py
│   │
│   ├── api/
│   │   ├── authentication.py
│   │   ├── users.py
│   │   ├── jobs.py
│   │   ├── companies.py
│   │   ├── resumes.py
│   │   ├── applications.py
│   │   ├── matching.py
│   │   ├── interviews.py
│   │   └── notifications.py
│   │
│   ├── core/
│   │   ├── config.py
│   │   ├── security.py
│   │   ├── database.py
│   │   └── logging.py
│   │
│   ├── models/
│   │   ├── user.py
│   │   ├── company.py
│   │   ├── job.py
│   │   ├── resume.py
│   │   ├── application.py
│   │   └── notification.py
│   │
│   ├── schemas/
│   │
│   ├── services/
│   │   ├── authentication/
│   │   ├── discovery/
│   │   ├── classification/
│   │   ├── matching/
│   │   ├── resume/
│   │   ├── applications/
│   │   └── ai/
│   │
│   ├── integrations/
│   │   ├── ats/
│   │   ├── career_pages/
│   │   ├── job_sources/
│   │   └── oauth/
│   │
│   ├── workers/
│   │
│   └── utils/
│
├── migrations/
├── tests/
├── requirements.txt
└── .env.example
<escape>```</escape>

## 5.2 Architectural Responsibilities

### API Layer

The API layer receives HTTP requests, validates input, checks authorization and delegates operations to services.

It should not contain large business logic implementations.

### Service Layer

The service layer implements application behaviour.

Examples:
- Job discovery orchestration.
- Resume parsing.
- Job classification.
- Matching calculations.
- Application status transitions.

### Integration Layer

The integration layer communicates with external systems.

Each external source should have a clearly defined adapter interface.

### Data Access Layer

Handles database queries, transactions, relationships and persistence.

Database operations should be centralized and reusable.

---

# 6. Authentication Architecture

Authentication must be shared across all authentication providers.

## 6.1 Supported Authentication Methods

- Email and password.
- Google OAuth.
- GitHub OAuth.
- Microsoft OAuth.

## 6.2 Authentication Flow

<escape>```text</escape>
             User
              |
          Login Page
              |
       Select Auth Method
              |
     +--------+---------+
     |        |         |
   Email   Google    GitHub /
   Login   OAuth     Microsoft
     |        |         |
     +--------+---------+
              |
       Backend Validation
              |
        User Resolution
              |
       Session Creation
              |
       Authentication
         Initialization
              |
          Dashboard
<escape>```</escape>

## 6.3 Authentication Requirements

- Passwords must be securely hashed.
- OAuth tokens must be validated.
- OAuth state and callback security must be enforced.
- Existing user accounts must be preserved.
- Account linking must verify ownership.
- Session persistence must survive normal page navigation and refresh.
- Protected API endpoints must verify authentication.
- Logout must invalidate the session.

The exact session implementation should be consistent across the frontend and backend. Cookie-based sessions or a carefully implemented access/refresh-token strategy may be used.

---

# 7. Database Architecture

## 7.1 Database Strategy

SQLAlchemy provides the database abstraction layer.

SQLite can support local installations, while PostgreSQL can be introduced when concurrency or larger workloads justify it.

Alembic manages schema migrations.

## 7.2 Core Entities

| Entity | Purpose |
|---|---|
| User | Account information |
| UserProfile | Candidate master profile |
| Resume | Uploaded resume |
| ResumeVersion | Historical resume versions |
| ResumeSkill | Skills associated with a resume |
| ResumeEvidence | Evidence supporting candidate claims |
| Company | Company information |
| CompanySource | Company discovery sources |
| Job | Canonical vacancy |
| JobSourceRecord | Individual source records |
| JobSkill | Skills associated with a job |
| SavedJob | User's saved vacancies |
| Application | Application tracking |
| ApplicationEvent | Application history |
| JobMatch | Matching results |
| Notification | User notifications |
| ScanRun | Discovery execution history |

## 7.3 Main Relationships

<escape>```text</escape>
User
 |
 +---- UserProfile
 |
 +---- Resume
 |       |
 |       +---- ResumeVersion
 |       |
 |       +---- ResumeSkill
 |       |
 |       +---- ResumeEvidence
 |
 +---- SavedJob ---- Job
 |                     |
 +---- Application     +---- Company
 |       |             |
 |       +---- ApplicationEvent
 |
 +---- JobMatch ------- Job
 |
 +---- Notification
<escape>```</escape>

## 7.4 Data Integrity

Important database rules:

- A user can maintain multiple resumes.
- A company can have multiple vacancies.
- A vacancy can have multiple source records.
- A saved job belongs to a user.
- An application references the specific job and resume version used.
- Job matching results should be associated with the relevant resume version.
- Deleting or hiding a job must not silently erase application history.

Use appropriate unique constraints, foreign keys and database indexes.

---

# 8. Job Discovery Architecture

Job discovery is one of Aileron's most important subsystems.

It should combine company-first discovery with permitted public vacancy sources.

## 8.1 Discovery Pipeline

<escape>```text</escape>
       Company Discovery
              |
       Company Verification
              |
       Career Page Discovery
              |
       Source Identification
              |
       Job Fetching
              |
       Job Extraction
              |
       Normalization
              |
       Job Classification
              |
       Experience Classification
              |
       Location Classification
              |
       Deduplication
              |
       Validation
              |
       Database Storage
              |
       Frontend Discovery
<escape>```</escape>

## 8.2 Company Discovery

The company discovery subsystem identifies potential employers.

Sources may include:
- Public company directories.
- Startup directories.
- Incubator portfolios.
- Company websites.
- Permitted search APIs.
- Public business information.

Company records should contain:

- Company name.
- Official website.
- Location.
- Industry.
- Careers page.
- Discovery source.
- Verification status.
- Last scan timestamp.

Possible verification statuses:

- Discovered.
- Verification Pending.
- Verified.
- Needs Review.
- Failed.

A successful HTTP response alone is not sufficient to verify a company.

## 8.3 Job Source Integrations

Potential supported integrations include:

| Source | Integration Approach |
|---|---|
| Greenhouse | Public job board endpoints |
| Lever | Public postings |
| Ashby | Public job board endpoints |
| Workday | Supported public career interfaces |
| SmartRecruiters | Public job endpoints |
| Recruitee | Public career endpoints |
| Workable | Supported public endpoints |
| Breezy HR | Public career pages |
| Company websites | HTML and structured data |
| RSS / Atom | Public feeds |
| XML Sitemap | Public sitemap extraction |
| JSON-LD | JobPosting structured data |

Each connector should be isolated so failures in one source do not stop the entire discovery process.

All integrations must respect source terms, robots directives and access restrictions.

## 8.4 Job Normalization

Different providers may represent the same vacancy differently.

Normalize:

- Job title.
- Company.
- Description.
- Responsibilities.
- Requirements.
- Location.
- Work mode.
- Experience.
- Salary.
- Employment type.
- Publication date.
- Expiration date.
- Application URL.

Preserve the original description and source provenance.

## 8.5 Job Deduplication

Use multiple signals:

1. ATS job identifier.
2. Canonical URL.
3. Employer requisition identifier.
4. Company and title.
5. Description fingerprint.
6. Similarity checks.

Different openings with the same title must remain separate.

Multiple source records for one vacancy should point to the same canonical job.

## 8.6 Job Classification

Aileron supports three discovery modes:

| Mode | Scope |
|---|---|
| Technical | Technology-related roles |
| Non-Technical | Business and non-technical roles |
| All Jobs | Both categories |

Classification should consider:
- Job title.
- Responsibilities.
- Skills.
- Description.
- Qualifications.

## 8.7 Fresher Classification

Experience categories:

- Fresher Eligible.
- Entry Level: 0–2 Years.
- Internship / Trainee.
- Experience Unclear.
- Experienced: More than 2 Years.

Missing experience information should not automatically result in rejection.

Uncertain jobs should remain visible with appropriate labels.

## 8.8 Location Classification

Normalize location variations such as Bangalore and Bengaluru.

Recognize Bengaluru localities and distinguish:

- On-site Bengaluru.
- Hybrid Bengaluru.
- Remote India.
- Remote International.
- Other Locations.

Do not infer that a vacancy is Bengaluru-based simply because the employer has an office there.

---

# 9. Job Matching Engine

## 9.1 Overview

The matching engine evaluates how relevant a vacancy is to a candidate's selected resume.

It combines deterministic rules with semantic analysis.

## 9.2 Matching Dimensions

| Dimension | Purpose |
|---|---|
| Technical Skills | Compare candidate and vacancy skills |
| Experience | Compare stated requirements |
| Education | Evaluate educational requirements |
| Project Relevance | Evaluate related project experience |
| Responsibilities | Compare relevant responsibilities |
| Location | Evaluate location compatibility |
| Work Mode | Evaluate remote, hybrid or on-site preference |

## 9.3 Matching Pipeline

<escape>```text</escape>
          Selected Resume
                 |
          Profile Extraction
                 |
          Skill Identification
                 |
                 +----------------+
                                  |
                             Job Description
                                  |
                           Requirement Extraction
                                  |
                           Deterministic Matching
                                  |
                           Semantic Similarity
                                  |
                           Eligibility Evaluation
                                  |
                           Score Aggregation
                                  |
                           Explanation Generation
                                  |
                             Match Result
<escape>```</escape>

## 9.4 Matching Principles

- Hard eligibility rules must be separated from preferences.
- Missing information should be treated as unknown, not automatically as failure.
- Semantic similarity must not replace explicit mandatory requirement checks.
- Match scores must be explainable.
- Different resumes may produce different match results for the same job.
- Scores must not be represented as employer ATS scores.

---

# 10. Resume Processing Architecture

## 10.1 Resume Processing Pipeline

<escape>```</escape>
          Resume Upload
                |
          File Validation
                |
         Text Extraction
                |
          Resume Parsing
                |
       Structured Information
                |
       Evidence Identification
                |
        User Verification
                |
       Resume Profile Storage
                |
        Matching / Studio
<escape>```</escape>

## 10.2 Extracted Information

- Name and contact details.
- Education.
- Skills.
- Projects.
- Work experience.
- Internships.
- Certifications.
- Achievements.
- Technical tools.

## 10.3 Resume Evidence

Claims should be associated with their supporting resume content.

The system must distinguish:

- Explicitly supported claims.
- Partially supported claims.
- Ambiguous claims.
- Unsupported claims.

Aileron must never fabricate candidate experience or qualifications.

## 10.4 Resume Versioning

Each edited or tailored resume should have a version history.

Applications should preserve the exact resume version used when the application was submitted.

---

# 11. ATS Resume Studio

ATS Resume Studio uses job descriptions and candidate evidence to prepare tailored resumes.

## Processing Flow

<escape>```text</escape>
         Saved Job
             |
       Job Description
             |
       Keyword Extraction
             |
       Resume Selection
             |
      Candidate Evidence
             |
      Keyword Comparison
             |
     +-------+-------+
     |       |       |
  Supported Partial Unsupported
     |       |       |
     +-------+-------+
             |
      User Confirmation
             |
       Resume Tailoring
             |
       Version Creation
             |
       DOCX / PDF Export
<escape>```</escape>

Only truthful, supported information may be incorporated into a resume.

Unsupported skills should be shown separately as skills to learn, not added as existing qualifications.

---

# 12. Application Management

The application management module tracks the candidate's progress.

## 12.1 Application Lifecycle

<escape>```text</escape>
Saved
  |
Ready to Apply
  |
Applied
  |
Assessment
  |
Interview Scheduled
  |
Interview Completed
  |
Offer / Rejected / Withdrawn
<escape>```</escape>

## 12.2 Application Data

Each application should track:

- Job reference.
- Company.
- Application status.
- Application date.
- Resume version.
- Cover letter version.
- Recruiter details.
- Notes.
- Interview dates.
- Status history.

## 12.3 Duplicate Prevention

When a job is marked as applied, the same canonical vacancy should not continue appearing as an undiscovered opportunity.

Duplicate source records should be resolved through canonical job identity.

Different vacancies from the same company must remain independently discoverable.

Application records must remain available even when vacancies expire or close.

---

# 13. Local AI Architecture

## 13.1 AI Service

The AI service layer provides a common interface for local models.

Ollama is the preferred local inference runtime.

## 13.2 Responsibilities

- Resume analysis.
- Semantic matching.
- Job requirement extraction.
- Resume improvement suggestions.
- Interview preparation.
- Skill-gap analysis.
- AI-assisted explanations.

## 13.3 Local Processing Flow

<escape>```text</escape>
        Backend Service
              |
          AI Manager
              |
        Model Selection
              |
           Ollama
              |
        Local LLM Model
              |
        Generated Result
              |
       Backend Validation
              |
        Frontend Response
<escape>```</escape>

## 13.4 Reliability

The AI integration should support:

- Configurable models.
- Model availability checks.
- Timeouts.
- Retry handling.
- GPU and CPU execution where supported.
- Structured output validation.
- Graceful failure handling.

Candidate-specific information must not silently be transmitted to cloud AI services.

---

# 14. Background Processing and Scheduling

Job discovery should operate independently of the browser.

## 14.1 Background Responsibilities

- Company discovery.
- Career page verification.
- Scheduled vacancy scans.
- Job updates.
- Expired vacancy detection.
- Deduplication.
- Matching refresh.
- Notification generation.

## 14.2 Scheduling Architecture

<escape>```text</escape>
          Scheduler
              |
         Scan Trigger
              |
       Discovery Worker
              |
        Source Connectors
              |
       Processing Pipeline
              |
          Database
              |
      Scan Result / Logs
              |
        Notifications
<escape>```</escape>

For local Windows deployment, a persistent worker and Windows Task Scheduler can be used depending on the implementation.

A failed scan should not prevent future scans.

Missed scans should be recoverable after application or system restart.

## 14.3 Scan Monitoring

Track:

- Scan start and completion.
- Sources attempted.
- Sources failed.
- Jobs fetched.
- Jobs parsed.
- Jobs rejected.
- Jobs added.
- Jobs updated.
- Duplicates detected.
- Execution duration.

---

# 15. API Architecture

The frontend communicates with the backend through REST APIs.

## 15.1 API Categories

| Category | Responsibilities |
|---|---|
| Authentication | Login, signup, OAuth, sessions |
| Users | User information and profile |
| Jobs | Discovery, filtering, details |
| Companies | Company information and sources |
| Resumes | Upload, parse, edit, export |
| Matching | Match results and explanations |
| Applications | Application lifecycle |
| Saved Jobs | Save and unsave vacancies |
| Interviews | Preparation and practice |
| Notifications | Alerts and reminders |
| System | Health and diagnostics |

## 15.2 API Design Principles

- Use consistent response structures.
- Validate requests with Pydantic.
- Use proper HTTP status codes.
- Protect sensitive endpoints.
- Implement pagination for large collections.
- Keep API error messages meaningful.
- Avoid exposing internal secrets.
- Document endpoints through OpenAPI.

Backend documentation is expected at:

`http://127.0.0.1:8000/docs`

---

# 16. Security Architecture

Security requirements include:

### Authentication
- Secure password hashing.
- OAuth validation.
- Session protection.
- Access control.
- Session expiration.

### API Security
- Input validation.
- Authorization checks.
- CORS configuration.
- Rate limiting for sensitive endpoints.
- Safe error responses.

### File Security
- File type validation.
- File size limits.
- Safe filename handling.
- Path traversal prevention.
- Secure storage.

### Data Security
- Environment-based secrets.
- No committed credentials.
- No sensitive tokens in logs.
- Controlled external API access.
- Database integrity.

### AI Security

External job descriptions and documents must be treated as untrusted input.

Prompt injection inside a job description must not be allowed to override system instructions or trigger unauthorized actions.

---

# 17. Deployment Architecture

## 17.1 Local Development

Expected development environment:

| Component | Address |
|---|---|
| Next.js | `http://127.0.0.1:3000` |
| FastAPI | `http://127.0.0.1:8000` |
| API Docs | `http://127.0.0.1:8000/docs` |

## 17.2 Windows Startup

The application should support:

- Dependency checks.
- Environment configuration validation.
- Backend startup.
- Frontend startup.
- Background worker startup.
- Health checks.
- Graceful shutdown.

Useful scripts:

| Script | Purpose |
|---|---|
| `install.ps1` | Install dependencies |
| `start.ps1` | Start the application |
| `stop.ps1` | Stop application processes |
| `backup.ps1` | Back up application data |
| `restore.ps1` | Restore application data |

Only scripts that actually exist and have been tested should be considered implemented.

## 17.3 Future Deployment

Potential future deployment options include:

- Docker Compose.
- PostgreSQL.
- Dedicated background workers.
- Remote application hosting.
- Object storage for uploaded files.

These should be introduced only when justified by operational requirements.

---

# 18. Observability and Error Handling

Every major subsystem should provide structured logs.

Important monitored areas:

- Authentication failures.
- API failures.
- Discovery failures.
- Source connector errors.
- Resume parsing errors.
- AI model failures.
- Database errors.
- Background worker failures.

The system should expose meaningful health information and discovery diagnostics.

Failures should be isolated whenever possible.

For example, one unavailable ATS provider should not stop other discovery connectors.

---

# 19. Testing Strategy

## 19.1 Unit Testing

Test:
- Classification rules.
- Job normalization.
- Deduplication.
- Matching calculations.
- Resume parsing.
- Authentication logic.

## 19.2 Integration Testing

Test:
- Frontend/backend communication.
- Database relationships.
- OAuth callbacks.
- Job connectors.
- Resume uploads.
- Background processing.
- Session persistence.

## 19.3 End-to-End Testing

Test complete user journeys:

1. Registration and login.
2. Resume upload.
3. Job discovery.
4. Job matching.
5. Saving a vacancy.
6. Resume tailoring.
7. Application tracking.
8. Interview preparation.
9. Logout and session expiration.

## 19.4 Data Quality Testing

Evaluate:
- Job relevance.
- Fresher classification accuracy.
- Location accuracy.
- Duplicate detection.
- Vacancy freshness.
- Original application URL validity.

Test results should distinguish mocked integrations from actual external-source tests.

---

# 20. Architectural Decisions

| Decision | Rationale |
|---|---|
| Next.js frontend | Modern component-based user interface |
| FastAPI backend | Python ecosystem and API development |
| SQLAlchemy | Database abstraction |
| Alembic | Versioned schema changes |
| Modular monolith | Simpler local deployment and maintenance |
| Local AI | Greater control over candidate data |
| Adapter-based connectors | Easier addition of new job sources |
| Canonical job records | Consistent deduplication |
| Resume versioning | Application history and traceability |
| Background discovery | Browser-independent monitoring |

## 20.1 Why a Modular Monolith?

Aileron does not need a complex microservices architecture at its current stage.

A modular monolith provides:

- Easier local development.
- Simpler debugging.
- Fewer deployment dependencies.
- Shared database transactions.
- Clear separation of responsibilities.
- A migration path toward separate services if future scale requires it.

The system should avoid introducing Redis, Celery, Kubernetes or other infrastructure solely for architectural appearance.

---

# 21. Future Improvements

Potential architectural improvements:

1. PostgreSQL with pgvector for larger-scale semantic search.
2. More ATS integrations.
3. Advanced company verification.
4. Distributed background workers when needed.
5. Improved semantic retrieval.
6. AI-assisted interview simulation.
7. Advanced job market analytics.
8. Multi-device synchronization.
9. Encrypted cloud backup as an optional feature.
10. More comprehensive observability.

---

# 22. Conclusion

Aileron is designed as a modular, privacy-conscious career intelligence platform.

Its architecture separates user interaction, backend business logic, external job discovery, AI processing and persistent storage.

The long-term objective is to create a reliable platform that helps candidates discover genuine opportunities, understand their suitability, prepare stronger applications and manage their career journey through one integrated system.

**Aileron — Discover opportunities. Build your future.**

---

*Architecture status: This document describes the intended system architecture. Component implementation and production readiness must be verified against the current source code and test results.*