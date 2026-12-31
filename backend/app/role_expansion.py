"""Configurable role/title expansion dictionaries and multi-query generator (Phase 2)."""

from __future__ import annotations

import re

ROLE_DICTIONARIES: dict[str, list[str]] = {
    "ai_ml": [
        "AI Engineer",
        "Junior AI Engineer",
        "ML Engineer",
        "Machine Learning Engineer",
        "Associate ML Engineer",
        "AI Developer",
        "Machine Learning Intern",
        "AI/ML Intern",
        "AI Research Associate",
        "Applied AI Engineer",
        "Generative AI Developer",
        "Generative AI Engineer",
        "Data Science Associate",
        "NLP Engineer",
        "LLM Engineer",
    ],
    "python_software": [
        "Python Developer",
        "Junior Python Developer",
        "Python Backend Developer",
        "Backend Developer",
        "Software Developer",
        "Software Engineer",
        "Associate Software Engineer",
        "Software Engineer I",
        "SDE 1",
        "SDE I",
        "System Engineer",
        "Systems Engineer",
        "Graduate Software Engineer",
        "Trainee Software Engineer",
        "Junior Backend Developer",
        "Associate Developer",
        "Application Developer",
        "Graduate Engineer Trainee",
        "Software Development Intern",
        "Software Engineering Intern",
        "Full Stack Developer",
        "Frontend Developer",
    ],
    "data": [
        "Data Analyst",
        "Junior Data Analyst",
        "Associate Data Analyst",
        "Business Data Analyst",
        "Business Intelligence Analyst",
        "BI Analyst",
        "Junior Data Scientist",
        "Data Science Associate",
        "Data Scientist",
        "Reporting Analyst",
        "MIS Analyst",
        "Data Operations Associate",
        "Analytics Associate",
        "Data Engineer",
    ],
    "other_technical": [
        "QA Engineer",
        "Automation Tester",
        "Test Engineer",
        "SDET",
        "Cloud Engineer",
        "DevOps Engineer",
        "Junior DevOps Engineer",
        "MLOps Engineer",
        "Technical Support Engineer",
        "IT Support Engineer",
        "IT Support Associate",
        "Research Associate",
        "Solutions Engineer",
        "Support Engineer",
    ],
    "non_technical_graduate": [
        "Business Analyst",
        "Junior Business Analyst",
        "Operations Analyst",
        "Data Operations Associate",
        "Management Trainee",
        "Graduate Trainee",
        "Project Coordinator",
        "Product Analyst",
        "Customer Success Associate",
        "HR Operations Associate",
        "HR Associate",
        "Talent Acquisition Associate",
        "Process Associate",
        "Research Associate",
        "Technical Recruiter",
        "Business Development Associate",
    ],
}

SENIORITY_MODIFIERS = ["", "Junior", "Associate", "Trainee", "Graduate", "Fresher", "Intern", "Early Career"]
LOCATION_QUERIES = [
    "Bengaluru",
    "Bangalore",
    "Electronic City",
    "Whitefield",
    "Koramangala",
    "Indiranagar",
    "HSR Layout",
    "Remote India",
    "Tumakuru",
]

TECH_TARGET_RE = re.compile(
    r"\b("
    r"ai|artificial intelligence|machine learning|ml\b|mlops|genai|gen ai|generative ai|llm|nlp|deep learning|applied ai|"
    r"python|django|fastapi|flask|backend|frontend|front[\s-]?end|full[\s-]?stack|software engineer|software developer|sde|swe|application developer|system engineer|systems engineer|"
    r"data analyst|data scientist|data science|data engineer|business intelligence|bi analyst|analytics|mis analyst|reporting analyst|business data|"
    r"qa engineer|test engineer|automation tester|sdet|quality assurance|automation engineer|"
    r"cloud engineer|devops|site reliability|sre|technical support|it support|support engineer|"
    r"research engineer|research associate|research scientist|graduate engineer|engineer trainee"
    r")\b",
    re.I,
)

NONTECH_GRAD_RE = re.compile(
    r"\b("
    r"business analyst|operations analyst|management trainee|graduate trainee|project coordinator|"
    r"product analyst|customer success|hr associate|talent acquisition|process associate|"
    r"technical recruiter|business development associate|data operations"
    r")\b",
    re.I,
)

UNRELATED_ROLE_RE = re.compile(
    r"\b("
    r"account executive|sales director|enterprise sales|regional sales|quota|"
    r"legal counsel|attorney|lawyer|paralegal|tax director|audit manager|chartered accountant|"
    r"physician|nurse|therapist|clinical|pharmacist|dentist|veterinar|"
    r"warehouse|driver|chef|barista|cashier|forklift|mechanic|electrician|plumber|"
    r"executive assistant|office manager|receptionist|facilities|real estate|"
    r"appraiser|car advocate|claims adjuster|mortgage|loan officer"
    r")\b",
    re.I,
)


def is_target_role(title: str, job_category: str = "technical") -> tuple[bool, str]:
    """Return (is_relevant, matched_group) for candidate's target fresher roles."""
    t = (title or "").strip()
    if UNRELATED_ROLE_RE.search(t):
        return False, "unrelated"
    for group, titles in ROLE_DICTIONARIES.items():
        for target in titles:
            if target.lower() in t.lower():
                return True, group
    if TECH_TARGET_RE.search(t):
        return True, "tech_adjacent"
    if NONTECH_GRAD_RE.search(t):
        return True, "non_technical_graduate"
    # Entry-level/intern roles are only relevant if not unrelated
    if re.search(r"\b(software|developer|engineer|data|python|ai|ml|analytics|cloud|qa)\b", t, re.I):
        return True, "tech_adjacent"
    return False, "off_target"


def generate_search_queries(groups: list[str] | None = None, max_queries: int = 60) -> list[dict[str, str]]:
    """Generate dynamic, diversified Bengaluru/India fresher queries across roles, ATS boards, and career sites."""
    selected = groups or ["ai_ml", "python_software", "data", "other_technical", "non_technical_graduate"]
    queries: list[dict[str, str]] = []
    seen: set[str] = set()

    def _add(group: str, role: str, loc: str, q: str) -> None:
        if q not in seen and len(queries) < max_queries:
            seen.add(q)
            queries.append({"group": group, "role": role, "location": loc, "query": q})

    # High-signal Bengaluru fresher seed queries requested by candidate
    for role, loc, q in (
        ("Python Developer", "Bangalore", "Python developer fresher Bangalore careers"),
        ("AI/ML Engineer", "Bengaluru", "AI ML engineer 0-2 years Bengaluru"),
        ("Data Analyst", "Bengaluru", "Junior data analyst Bengaluru entry level"),
        ("Graduate Engineer Trainee", "Bangalore", "Graduate engineer trainee Bangalore"),
        ("Generative AI Intern", "Bengaluru", "Generative AI internship Bengaluru"),
        ("Junior Software Engineer", "Bengaluru", "Junior software engineer Bengaluru 0 years"),
        ("Data Scientist", "Bangalore", "Data science fresher Bangalore company careers"),
        ("Business Analyst", "Bengaluru", "Business analyst fresher Bengaluru careers"),
        ("Software Engineer", "Remote India", "Entry level software engineer remote India"),
        ("Associate Software Engineer", "Bengaluru", "Associate software engineer Bengaluru 0-2 years"),
    ):
        _add("priority_blr", role, loc, q)

    for g in selected:
        for role in ROLE_DICTIONARIES.get(g, [])[:6]:
            for mod in ("fresher", "0-2 years", "entry level", "internship"):
                loc = "Bengaluru" if mod != "entry level" else "Bangalore"
                _add(g, role, loc, f"{role} {mod} {loc} careers")
            for ats_site in ("site:boards.greenhouse.io", "site:jobs.lever.co", "site:jobs.ashbyhq.com"):
                _add(f"{g}_ats", role, "Bengaluru", f'{ats_site} "{role}" ("Bengaluru" OR "Bangalore")')
    for prog in (
        "Graduate Engineer Trainee Bengaluru official careers",
        "2026 graduate software engineer India careers",
        "AI ML internship Bengaluru official careers",
        "Python intern remote India official careers",
        "Management trainee Bengaluru fresher careers",
    ):
        _add("early_careers", prog, "India", prog)
    return queries[:max_queries]
