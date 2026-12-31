"""Normalization, canonicalization, safe HTML preservation, and structured extraction helpers."""

from __future__ import annotations

import hashlib
import html as html_lib
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from bs4 import BeautifulSoup, NavigableString, Tag

from app.preferences import EDUCATION_TERMS, KNOWN_SKILLS

# NOTE: Never strip gh_jid / ashby_jid — Stripe, Databricks, and Slice rely on gh_jid for unique job URLs!
TRACKING_PARAMS = {
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "gh_src", "ref", "source", "src", "lever-source",
    "fbclid", "gclid", "mc_cid", "mc_eid",
}

_ALLOWED_TAGS = frozenset({
    "p", "br", "div", "section", "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li", "strong", "b", "em", "i", "u", "blockquote",
    "a", "hr", "table", "thead", "tbody", "tr", "th", "td", "code", "pre",
})
_DROP_TAGS = frozenset({
    "script", "style", "iframe", "object", "embed", "noscript",
    "svg", "img", "form", "input", "button", "meta", "link", "textarea", "select",
})
_HTML_TAG_RE = re.compile(r"<(?:p|br|div|ul|ol|li|h[1-6]|strong|em|b|i|a|table|section)\b", re.I)
_ESCAPED_TAG_RE = re.compile(r"&lt;/?(?:p|br|div|ul|ol|li|h[1-6]|strong|em|b|i|a|span)\b", re.I)


def canonicalize_url(url: str) -> str:
    """Return a clean canonical URL without tracking parameters or fragments."""
    raw = (url or "").strip()
    if not raw:
        return ""
    try:
        p = urlparse(raw)
    except ValueError:
        return raw
    scheme = (p.scheme or "https").lower()
    netloc = (p.netloc or "").lower()
    if netloc.endswith(":443") and scheme == "https":
        netloc = netloc[:-4]
    elif netloc.endswith(":80") and scheme == "http":
        netloc = netloc[:-3]
    path = re.sub(r"/{2,}", "/", p.path or "/")
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]
    query_pairs = [
        (k, v)
        for k, v in parse_qsl(p.query, keep_blank_values=False)
        if k.lower() not in TRACKING_PARAMS
    ]
    query = urlencode(sorted(query_pairs))
    return urlunparse((scheme, netloc, path, "", query, ""))


def extract_domain(url: str) -> str:
    """Extract normalized hostname without leading www."""
    try:
        host = (urlparse(str(url)).hostname or "").lower().strip(".")
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def job_fingerprint(title: str, company: str, description: str) -> str:
    """Generate a stable SHA-256 fingerprint for deduplication."""
    norm_title = re.sub(r"\s+", " ", (title or "").strip().lower())
    norm_company = re.sub(r"\s+", " ", (company or "").strip().lower())
    norm_desc = re.sub(r"\s+", " ", (plain_text(description) or "").strip().lower())
    return hashlib.sha256(f"{norm_title}|{norm_company}|{norm_desc}".encode("utf-8")).hexdigest()


def _unescape_html_fully(raw: str) -> str:
    """Decode HTML-entity-escaped markup (e.g. Greenhouse &lt;p&gt;) up to two passes."""
    text = str(raw or "")
    for _ in range(2):
        if _ESCAPED_TAG_RE.search(text):
            text = html_lib.unescape(text)
        else:
            break
    return text


def _text_to_html(text: str) -> str:
    """Convert structured plain text with newlines/bullets into semantic HTML paragraphs/lists."""
    lines = [l.rstrip() for l in (text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    out: list[str] = []
    in_list = False
    for raw in lines:
        s = raw.strip()
        if not s:
            if in_list:
                out.append("</ul>")
                in_list = False
            continue
        if re.match(r"^(?:[-*•▪●]|(\d+[.)]))\s+", s):
            item = re.sub(r"^(?:[-*•▪●]|\d+[.)])\s+", "", s).strip()
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append(f"<li>{html_lib.escape(item)}</li>")
        elif len(s) <= 80 and (s.endswith(":") or s.startswith("## ")):
            if in_list:
                out.append("</ul>")
                in_list = False
            heading = s.lstrip("#").strip().rstrip(":")
            out.append(f"<h3>{html_lib.escape(heading)}</h3>")
        else:
            if in_list:
                out.append("</ul>")
                in_list = False
            out.append(f"<p>{html_lib.escape(s)}</p>")
    if in_list:
        out.append("</ul>")
    return "\n".join(out)


def sanitize_job_html(value: Any, max_len: int = 80000) -> str:
    """Sanitize unsafe HTML while preserving headings, paragraphs, lists, bold, and safe links."""
    if not value:
        return ""
    raw = _unescape_html_fully(str(value)).strip()
    if not raw:
        return ""
    if not _HTML_TAG_RE.search(raw):
        return _text_to_html(raw)[:max_len]

    soup = BeautifulSoup(raw, "html.parser")
    for tag in list(soup.find_all(True)):
        name = tag.name.lower() if tag.name else ""
        if name in _DROP_TAGS:
            tag.decompose()
            continue
        if name not in _ALLOWED_TAGS:
            tag.unwrap()
            continue
        if name == "a":
            href = str(tag.get("href") or "").strip()
            if href.startswith(("http://", "https://", "mailto:")):
                tag.attrs = {"href": href, "target": "_blank", "rel": "noopener noreferrer"}
            else:
                tag.unwrap()
                continue
        else:
            tag.attrs = {}

    # Remove completely empty non-void blocks
    for tag in list(soup.find_all(["p", "div", "span", "h1", "h2", "h3", "h4", "h5", "h6", "li"])):
        if not tag.get_text(strip=True) and not tag.find(["br", "hr", "a"]):
            tag.decompose()

    cleaned = str(soup).strip()
    # Clean excessive blank lines and trailing &nbsp;
    cleaned = cleaned.replace("\xa0", " ")
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned[:max_len]


def plain_text_structured(value: Any, max_len: int = 60000) -> str:
    """Convert HTML or text into clean readable plain text preserving paragraphs, headings, and bullets."""
    if not value:
        return ""
    raw = _unescape_html_fully(str(value))
    if not _HTML_TAG_RE.search(raw):
        cleaned = html_lib.unescape(raw).replace("\xa0", " ")
        cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
        cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
        return cleaned.strip()[:max_len]

    soup = BeautifulSoup(raw, "html.parser")
    for tag in list(soup.find_all(_DROP_TAGS)):
        tag.decompose()
    for br in soup.find_all("br"):
        br.replace_with("\n")
    for li in soup.find_all("li"):
        li.insert_before("\n• ")
        li.append("\n")
    for h in soup.find_all(["h1", "h2", "h3", "h4", "h5", "h6"]):
        h.insert_before("\n\n")
        h.append("\n")
    for blk in soup.find_all(["p", "div", "section", "blockquote", "tr", "hr"]):
        blk.insert_before("\n")
        blk.append("\n")

    txt = soup.get_text("")
    txt = html_lib.unescape(txt).replace("\xa0", " ")
    lines = [re.sub(r"[ \t]+", " ", l).strip() for l in txt.split("\n")]
    out_lines: list[str] = []
    blank_count = 0
    for l in lines:
        if not l:
            blank_count += 1
            if blank_count == 1 and out_lines:
                out_lines.append("")
        else:
            blank_count = 0
            out_lines.append(l)
    return "\n".join(out_lines).strip()[:max_len]


def plain_text(value: Any, max_len: int = 50000) -> str:
    """Single-line whitespace-normalized plain text (for fingerprints/skills/regex checks)."""
    structured = plain_text_structured(value, max_len=max_len)
    return re.sub(r"\s+", " ", structured).strip()[:max_len]


_RESP_HEADING_RE = re.compile(
    r"^(?:responsibilities|key\s+responsibilities|what\s+you(?:'ll|\s+will)\s+do|your\s+role|in\s+this\s+role|role\s+overview|duties|day\s+to\s+day|key\s+accountabilities|the\s+impact\s+you(?:'ll|\s+will)\s+make|about\s+the\s+role|job\s+description)\b",
    re.I,
)
_REQ_HEADING_RE = re.compile(
    r"^(?:requirements|minimum\s+qualifications|basic\s+qualifications|required\s+qualifications|qualifications|what\s+you\s+bring|what\s+we(?:'re|\s+are)\s+looking\s+for|must\s+have|who\s+you\s+are|skills\s+and\s+experience|you\s+should\s+apply\s+if)\b",
    re.I,
)
_PREF_HEADING_RE = re.compile(
    r"^(?:preferred(?:\s+qualifications)?|nice\s+to\s+have|bonus(?:\s+points)?|good\s+to\s+have|desirable|plus|optional|additional\s+qualifications|what\s+sets\s+you\s+apart)\b",
    re.I,
)
_COMPANY_INTRO_HEADING_RE = re.compile(
    r"^(?:who\s+we\s+are|about\s+us|company\s+description|our\s+company|our\s+mission|about\s+(?!you\b|the\s+(?:role|job|team|position|opportunity|work)\b|this\s+(?:role|job|team|position)\b|our\s+team\b)[a-z0-9 .&-]{2,40})\s*:?$",
    re.I,
)
_ROLE_START_HEADING_RE = re.compile(
    r"^(?:job\s+description|about\s+the\s+role|the\s+role|role\s+overview|position\s+summary|what\s+you(?:'ll|\s+will)\s+do|responsibilities|key\s+responsibilities|qualifications|requirements|what\s+we(?:'re|\s+are)\s+looking\s+for|your\s+impact)\b",
    re.I,
)


def extract_job_sections(raw_value: str, company_name: str = "") -> dict[str, Any]:
    """Separate company boilerplate from role description and extract structured bullet lists.

    Never fabricates content or discards real job description data.
    """
    full_html = sanitize_job_html(raw_value)
    structured_text = plain_text_structured(full_html)
    flat_len = len(re.sub(r"\s+", " ", structured_text).strip())

    responsibilities: list[str] = []
    requirements: list[str] = []
    preferred: list[str] = []
    company_overview_parts: list[str] = []
    role_html = full_html

    if full_html:
        soup = BeautifulSoup(full_html, "html.parser")
        current_sec = ""
        for el in soup.find_all(["h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "strong"]):
            if el.name == "strong" and el.parent and el.parent.name in ("p", "li") and len(el.parent.get_text(strip=True)) > len(el.get_text(strip=True)) + 12:
                continue
            txt = el.get_text(" ", strip=True)
            if not txt:
                continue
            is_heading = el.name in ("h1", "h2", "h3", "h4", "h5", "h6") or (el.name == "strong" and len(txt) <= 85) or (el.name == "p" and len(txt) <= 65 and txt.endswith(":"))
            if is_heading:
                head_clean = txt.rstrip(":").strip()
                if _PREF_HEADING_RE.match(head_clean):
                    current_sec = "pref"
                    continue
                if _REQ_HEADING_RE.match(head_clean):
                    current_sec = "req"
                    continue
                if _RESP_HEADING_RE.match(head_clean):
                    current_sec = "resp"
                    continue
                if _COMPANY_INTRO_HEADING_RE.match(head_clean):
                    current_sec = "company"
                    continue
                if el.name in ("h1", "h2", "h3", "h4"):
                    current_sec = "other"
                    continue
            if el.name == "li" and len(txt) >= 12:
                if current_sec == "resp" and len(responsibilities) < 20:
                    responsibilities.append(txt[:400])
                elif current_sec == "req" and len(requirements) < 20:
                    requirements.append(txt[:400])
                elif current_sec == "pref" and len(preferred) < 15:
                    preferred.append(txt[:400])
            elif el.name == "p" and current_sec == "company" and len(company_overview_parts) < 4:
                company_overview_parts.append(txt[:600])

        # Try separating a leading "Company Description:" / "Who we are" block when a real role heading follows
        blocks = [c for c in soup.children if not (isinstance(c, NavigableString) and not str(c).strip())]
        split_idx = None
        saw_company_intro = False
        for i, node in enumerate(blocks[:10]):
            ntxt = node.get_text(" ", strip=True) if isinstance(node, Tag) else str(node).strip()
            if not ntxt:
                continue
            head_probe = ntxt.split(":", 1)[0].strip()[:60]
            if i == 0 and (
                _COMPANY_INTRO_HEADING_RE.match(head_probe)
                or (company_name and ntxt.lower().startswith(f"about {company_name.lower()}"))
                or ntxt.lower().startswith("company description")
            ):
                saw_company_intro = True
                continue
            if saw_company_intro and _ROLE_START_HEADING_RE.match(head_probe):
                split_idx = i
                break
        if split_idx is not None and split_idx > 0:
            intro_nodes = blocks[:split_idx]
            role_nodes = blocks[split_idx:]
            intro_txt = "\n\n".join(
                (n.get_text(" ", strip=True) if isinstance(n, Tag) else str(n).strip()) for n in intro_nodes
            ).strip()
            role_candidate = "\n".join(str(n) for n in role_nodes).strip()
            if len(plain_text(role_candidate)) >= 180:
                role_html = role_candidate
                if not company_overview_parts and intro_txt:
                    company_overview_parts = [intro_txt[:1800]]

    has_role_signals = bool(
        responsibilities or requirements or re.search(
            r"\b(responsibilities|what you(?:'ll| will) do|requirements|qualifications|experience|must have|build|develop|design|analyze)\b",
            structured_text,
            re.I,
        )
    )
    if flat_len == 0:
        quality = "missing"
        note = "Full job description unavailable from the source."
    elif not has_role_signals and company_overview_parts and len(plain_text(role_html)) < 220:
        quality = "company_only"
        note = "Source provided only a company overview without specific role responsibilities or requirements."
    elif flat_len < 180:
        quality = "incomplete"
        note = "The source posting contains limited description text. Check the original listing directly for complete details."
    else:
        quality = "complete"
        note = ""

    return {
        "description_text": structured_text,
        "description_html": full_html,
        "role_description_html": role_html,
        "company_overview": "\n\n".join(company_overview_parts)[:2000],
        "responsibilities_list": responsibilities,
        "requirements_list": requirements,
        "preferred_list": preferred,
        "description_quality": quality,
        "description_status_note": note,
        "is_incomplete": quality != "complete",
    }


def parse_posted(value: Any) -> datetime | None:
    """Parse ISO string or epoch timestamp (s or ms) to timezone-aware UTC datetime."""
    if value is None or value == "":
        return None
    try:
        if isinstance(value, (int, float)):
            ts = value / 1000.0 if value > 10_000_000_000 else float(value)
            return datetime.fromtimestamp(ts, tz=timezone.utc)
        s = str(value).strip()
        if s.isdigit():
            num = int(s)
            ts = num / 1000.0 if num > 10_000_000_000 else float(num)
            return datetime.fromtimestamp(ts, tz=timezone.utc)
        try:
            parsed = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            parsed = parsedate_to_datetime(s)
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except (ValueError, OverflowError, OSError, TypeError):
        return None


def infer_experience(description: str, title: str = "") -> str:
    """Extract explicit experience requirement if stated in the posting."""
    combined = f"{title} {plain_text(description)}"
    if re.search(r"\bintern(ship)?\b", title or "", re.I):
        return "Internship"
    patterns = [
        r"\b(?:minimum\s+|at least\s+)?\d+\s*(?:[-–to]+\s*\d+\s*)?\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+relevant)?\s+experience\b",
        r"\b(?:0[-–]1|0[-–]2|1[-–]2|1[-–]3|2[-–]4|3[-–]5|5\+)\s*(?:years?|yrs?)\b",
        r"\bfreshers?\b|\bentry[- ]level\b|\bnew grad(?:uate)?\b",
    ]
    for pattern in patterns:
        m = re.search(pattern, combined, re.I)
        if m:
            return re.sub(r"\s+", " ", m.group(0)).strip()[:120]
    return ""


def infer_workplace(location: str, description: str = "", explicit: str = "") -> str:
    """Normalize work arrangement to Remote, Hybrid, On-site, or empty if unknown."""
    raw = (explicit or "").strip().lower()
    if "remote" in raw:
        return "Remote"
    if "hybrid" in raw:
        return "Hybrid"
    if raw in ("onsite", "on-site", "on site", "office", "in-office", "in person"):
        return "On-site"

    loc = (location or "").lower()
    if "remote" in loc or "work from home" in loc or "wfh" in loc:
        return "Remote"
    if "hybrid" in loc:
        return "Hybrid"
    desc_head = plain_text(description)[:1200].lower()
    if re.search(r"\bfully remote\b|\b100% remote\b|\bremote[- ]first\b", desc_head):
        return "Remote"
    if re.search(r"\bhybrid\b", desc_head):
        return "Hybrid"
    if re.search(r"\bon[- ]site\b|\bin[- ]office\b|\bwork from office\b", desc_head):
        return "On-site"
    return ""


def infer_salary(description: str, explicit: str = "") -> str:
    """Extract salary/compensation only when explicitly stated."""
    if explicit and explicit.strip():
        return explicit.strip()[:180]
    text = plain_text(description)
    patterns = [
        r"(?:₹|\bINR\b|\bRs\.)\s*\d[\d,]*(?:\.\d+)?\s*(?:LPA|lakhs?|crores?|k|K|/mo|/month|/year)?(?:\s*[-–to]+\s*(?:₹|\bINR\b|\bRs\.)?\s*\d[\d,]*(?:\.\d+)?\s*(?:LPA|lakhs?|crores?|k|K|/mo|/month|/year)?)?",
        r"\$\s*\d[\d,]*(?:\.\d+)?\s*(?:k|K)?\s*[-–to]+\s*\$?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|K)(?:\s*(?:per year|/yr|/year|USD))?",
    ]
    for pattern in patterns:
        m = re.search(pattern, text, re.I)
        if m:
            return re.sub(r"\s+", " ", m.group(0)).strip()[:180]
    return ""


def infer_education(description: str) -> str:
    """Extract education requirement sentence/snippet if explicitly mentioned."""
    text = plain_text(description)
    m = re.search(
        r"\b(?:bachelor'?s?|master'?s?|b\.?\s?tech|m\.?\s?tech|b\.e\.?|b\.?\s?sc|m\.?\s?sc|bca|mca|ph\.?\s?d)\b[^.:\n]{0,120}",
        text,
        re.I,
    )
    if m:
        return re.sub(r"\s+", " ", m.group(0)).strip()[:240]
    lower = text.lower()
    found = [t for t in EDUCATION_TERMS if t in lower]
    return ", ".join(found[:3]) if found else ""


def extract_skills_from_text(text: str) -> list[str]:
    """Extract known technical skills using word-boundary safe matching."""
    lower = f" {plain_text(text).lower()} "
    found: set[str] = set()
    for skill in KNOWN_SKILLS:
        esc = re.escape(skill)
        if re.search(rf"(?<![a-z0-9]){esc}(?![a-z0-9])", lower):
            found.add(skill)
    return sorted(found)


def split_required_preferred_skills(title: str, description: str) -> tuple[list[str], list[str]]:
    """Split detected skills into required vs preferred based on section headings."""
    desc = plain_text_structured(description)
    pref_match = re.search(
        r"(?:preferred|nice to have|bonus|good to have|plus|optional|desirable)[^:.\n]*[:\n](.*)",
        desc,
        re.I | re.S,
    )
    if pref_match:
        split_pos = pref_match.start()
        req_text = f"{title} {desc[:split_pos]}"
        pref_text = pref_match.group(1)[:4000]
        required = extract_skills_from_text(req_text)
        preferred = [s for s in extract_skills_from_text(pref_text) if s not in required]
        return required, preferred
    return extract_skills_from_text(f"{title} {desc}"), []
