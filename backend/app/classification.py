"""Technical vs Non-Technical job classification using title, description, and responsibilities."""

from __future__ import annotations

import re

TECHNICAL_TITLE_SIGNALS = [
    "engineer", "developer", "programmer", "architect", "scientist",
    "machine learning", "ml ", "ai ", "artificial intelligence", "deep learning",
    "generative ai", "genai", "llm", "nlp", "data analyst", "analytics engineer",
    "mlops", "devops", "sre", "cloud", "qa ", "quality assurance", "test automation",
    "sdet", "cybersecurity", "security", "network", "systems administrator",
    "database", "dba", "python", "java", "backend", "frontend", "full stack",
    "fullstack", "software", "platform", "infrastructure", "technical support",
    "research engineer", "research scientist", "embedded", "ios", "android",
    "mobile", "site reliability", "data engineering", "data engineer",
]

NON_TECHNICAL_TITLE_SIGNALS = [
    "business analyst", "business development", "bda", "bdr", "sdr", "sales",
    "account executive", "account manager", "operations", "management trainee",
    "project coordinator", "program coordinator", "product analyst",
    "human resources", "hr ", "hrbp", "people ops", "people partner",
    "customer success", "customer experience", "client relationship", "customer support", "marketing", "digital marketing",
    "content", "social media", "seo", "communications", "public relations",
    "process associate", "research associate", "finance", "accounting",
    "legal", "counsel", "compliance", "policy", "executive assistant",
    "office manager", "workplace", "partnerships", "community", "brand",
    "events", "procurement", "supply chain", "logistics", "admin",
]

TECHNICAL_DESC_SIGNALS = [
    "python", "java", "javascript", "typescript", "c++", "golang", "rust",
    "pytorch", "tensorflow", "scikit-learn", "docker", "kubernetes", "aws",
    "gcp", "azure", "rest api", "graphql", "microservices", "ci/cd", "git",
    "sql", "nosql", "postgresql", "mongodb", "redis", "kafka", "spark",
    "machine learning", "neural network", "llm", "fastapi", "django", "flask",
    "react", "node.js", "linux", "terraform", "algorithm", "data structure",
    "code review", "unit test", "deployment", "distributed system",
]

NON_TECHNICAL_DESC_SIGNALS = [
    "stakeholder management", "pipeline generation", "lead generation",
    "cold calling", "quota", "crm", "salesforce", "hubspot", "negotiation",
    "contract", "onboarding", "employee relations", "interview scheduling",
    "sourcing candidates", "campaign", "brand awareness", "social media",
    "seo", "content strategy", "copywriting", "client retention", "renewal",
    "upsell", "vendor management", "budgeting", "forecasting", "excel",
    "powerpoint", "presentation", "market research", "go-to-market",
    "cross-functional coordination", "sop", "process improvement", "compliance",
]

NON_TECH_SKILLS = [
    "communication", "stakeholder management", "project management",
    "project coordination", "presentation", "excel", "google sheets",
    "powerpoint", "ms office", "business analysis", "market research",
    "sales", "business development", "lead generation", "crm", "salesforce",
    "hubspot", "customer success", "client management", "negotiation",
    "operations", "process improvement", "sop", "recruitment",
    "talent acquisition", "sourcing", "hr operations", "employee engagement",
    "marketing", "digital marketing", "seo", "sem", "social media",
    "content writing", "copywriting", "reporting", "analytics",
    "problem solving", "time management", "collaboration", "leadership",
    "research", "documentation", "budgeting", "forecasting", "vendor management",
]


def classify_job(title: str, description: str = "") -> str:
    """Classify a job into 'technical' or 'non_technical' using title AND description."""
    t = f" {(title or '').lower()} "
    d = f" {(description or '')[:5000].lower()} "

    t_tech = sum(1 for kw in TECHNICAL_TITLE_SIGNALS if kw in t)
    t_nontech = sum(1 for kw in NON_TECHNICAL_TITLE_SIGNALS if kw in t)

    # Strong title signals weighted heavily, but description resolves ambiguity
    tech_score = t_tech * 3.0
    nontech_score = t_nontech * 3.0

    # Special case: "Technical Recruiter" / "Customer Experience" are non-technical
    if "recruiter" in t or "talent acquisition" in t or "hr " in t or "customer experience" in t or "people ops" in t or "people partner" in t:
        nontech_score += 4.5

    # Special case: "Product Analyst" / "Business Analyst" lean non-technical unless heavily coding-focused
    if "business analyst" in t or "operations analyst" in t or "product analyst" in t:
        nontech_score += 2.0

    d_tech = sum(1 for kw in TECHNICAL_DESC_SIGNALS if re.search(rf"(?<![a-z0-9]){re.escape(kw)}(?![a-z0-9])", d))
    d_nontech = sum(1 for kw in NON_TECHNICAL_DESC_SIGNALS if kw in d)

    tech_score += min(d_tech, 10) * 0.6
    nontech_score += min(d_nontech, 10) * 0.7

    return "non_technical" if nontech_score > tech_score else "technical"


def extract_non_tech_skills(text: str) -> list[str]:
    """Extract business, analytical, communication, and soft skills from text."""
    lower = f" {(text or '').lower()} "
    found: set[str] = set()
    for skill in NON_TECH_SKILLS:
        if skill in lower:
            found.add(skill)
    return sorted(found)
