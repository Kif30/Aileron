"""Strict Fresher Classification Engine & Remote-India Eligibility Validator.

Fixes & guarantees:
1. Strips HTML tags cleanly via plain_text_structured() BEFORE scanning clauses so quotes/evidence
   never contain raw <div>/<h2> tags and bullet boundaries are preserved accurately.
2. Separates MANDATORY vs PREFERRED experience — preferred years never disqualify a fresher.
3. Correctly handles ranges like "2-5 years", "3-5 years", "1-3 years" without inflating the
   single number ("5+ yrs").
4. Supports all requested fresher/entry-level wording (fresher, fresh/recent graduates, 0 years,
   0-1, 0-2, entry level, junior, trainee, GET, associate, internship, apprenticeship, no prior
   professional experience required).
5. Retains ambiguous postings as 'experience_unclear' (never silently discards them).
6. Uses canonical Bengaluru locality regex strictly on vacancy location (never company HQ).
"""

from __future__ import annotations

import re
from typing import Any

from app.locations import INDIA_LOCATION_RE
from app.normalize import plain_text_structured

FRESHER_FRIENDLY_CATEGORIES = {
    "explicitly_fresher_friendly",
    "0_years",
    "0_1_years",
    "0_2_years",
    "graduate_trainee",
    "graduate_programme",
    "internship",
    "apprenticeship",
    # Backwards-compatible aliases
    "fresher_accepted",
    "graduate_entry",
}

EXPERIENCE_BUCKET_LABELS = {
    "explicitly_fresher_friendly": "Explicit fresher eligible",
    "0_years": "Explicit fresher eligible",
    "0_1_years": "Entry-level, 0–2 years",
    "0_2_years": "Entry-level, 0–2 years",
    "internship": "Internship / trainee",
    "apprenticeship": "Internship / trainee",
    "graduate_trainee": "Internship / trainee",
    "graduate_programme": "Explicit fresher eligible",
    "experience_unclear": "Experience unclear",
    "experienced_only": "Requires more than 2 years",
}

_SENIOR_TITLE_RE = re.compile(
    r"\b("
    r"staff|principal|distinguished|fellow|director|vp|vice\s+president|head\s+of|chief|"
    r"architect|senior|sr\.?|lead|tech\s+lead|team\s+lead|founding|"
    r"engineering\s+manager|product\s+manager|program\s+manager|project\s+manager|"
    r"regional\s+manager|account\s+manager|general\s+manager|cluster\s+head|"
    r"marketing\s+manager|manager[\s\-]+|relationship\s+manager|"
    r"deputy\s+manager|assistant\s+manager|senior\s+manager|senior\s+associate|"
    r"sde[\s\-]*(?:2|3|4|ii|iii|iv)|"
    r"software\s+(?:development\s+)?engineer[\s\-]*(?:2|3|4|ii|iii|iv)|"
    r"engineer[\s\-]+(?:ii|iii|iv|v|2|3|4|5)\b|"
    r"data\s+scientist[\s\-]*(?:ii|iii|iv|2|3|4)\b|"
    r"analyst[\s\-]+(?:ii|iii|iv|2|3|4)\b|"
    r"level[\s\-]*[3456]|l[3456]\b|"
    r"strategist\s+(?:ii|iii|iv|2|3)"
    r")\b",
    re.I,
)

_PREFERRED_PREFIX_RE = re.compile(
    r"(?:preferred|nice\s+to\s+have|bonus|plus|good\s+to\s+have|desirable|ideally|a\s+plus|optional|advantageous)",
    re.I,
)

_NON_EXPERIENCE_CONTEXT_RE = re.compile(
    r"(?:founded|established|for\s+over|in\s+business|serving|more\s+than\s+\d+\s+years\s+of\s+(?:history|innovation|research|growth)|last\s+\d+\s+years|past\s+\d+\s+years|next\s+\d+\s+years|years\s+running)",
    re.I,
)

# Order matters: match explicit ranges BEFORE standalone "N+" so "2-5+ years" is read as range (2, 5)
_RANGE_PAT = re.compile(
    r"\b(\d{1,2})\s*(?:[-–—]|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[a-z/&-]+){0,3}\s*(?:experience|exp)?\b",
    re.I,
)
_PLUS_PAT = re.compile(
    r"\b(?:minimum(?:\s+of)?|at\s+least|requires?|requiring|must\s+have|with)?\s*(\d{1,2})\s*\+\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[a-z/&-]+){0,3}\s*(?:experience|exp)?\b",
    re.I,
)
_MIN_PAT = re.compile(
    r"\b(?:minimum(?:\s+of)?|at\s+least|requires?|requiring|must\s+have)\s+(\d{1,2})\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[a-z/&-]+){0,3}\s*(?:experience|exp)\b",
    re.I,
)
_EXACT_PAT = re.compile(
    r"\b(\d{1,2})\s+(?:years?|yrs?)(?:\s+of)?\s+(?:relevant|industry|professional|hands[- ]?on|work|software|engineering|backend|frontend|data|sales|marketing|product|operations|analytics|management|finance|hr|recruiting|qa|testing|support|it)\s+experience\b",
    re.I,
)


def _clean_for_scan(text: str) -> str:
    """Convert raw HTML or markdown into clean line-delimited plain text."""
    if not text:
        return ""
    if "<" in text and ">" in text:
        return plain_text_structured(text)
    return text


def _extract_mandatory_preferred_years(text: str) -> dict[str, Any]:
    """Scan sentences/bullets cleanly to separate mandatory vs preferred year requirements."""
    cleaned = _clean_for_scan(text)[:14000]
    clauses = re.split(r"\n+|(?<=[.!?;])\s+|\s*[•▪]\s*", cleaned)

    mandatory_ranges: list[tuple[int, int | None, str]] = []
    preferred_ranges: list[tuple[int, int | None, str]] = []
    in_preferred_section = False

    for raw in clauses:
        clause = re.sub(r"\s+", " ", raw).strip(" -•*\t")
        if not clause:
            continue
        if re.search(
            r"^(?:preferred|nice\s+to\s+have|bonus|good\s+to\s+have|optional|additional\s+qualifications|what\s+sets\s+you\s+apart|preferred\s+qualifications|bonus\s+points)[:\s]*$",
            clause,
            re.I,
        ):
            in_preferred_section = True
            continue
        if re.search(
            r"^(?:requirements|required|must\s+have|minimum\s+qualifications|basic\s+qualifications|what\s+you\s+bring|who\s+you\s+are|what\s+we(?:'|\u2019)?re\s+looking\s+for|qualifications)[:\s]*$",
            clause,
            re.I,
        ):
            in_preferred_section = False
            continue
        if _NON_EXPERIENCE_CONTEXT_RE.search(clause) and "experience" not in clause.lower():
            continue

        is_pref = in_preferred_section or bool(_PREFERRED_PREFIX_RE.search(clause))
        has_exp_ctx = bool(
            re.search(
                r"\b(experience|exp|background|working|track\s+record|career|hands[- ]?on|minimum|required|must|role|field|industry|proven)\b",
                clause,
                re.I,
            )
        )

        matched_spans: list[tuple[int, int]] = []

        def _overlaps(s: int, e: int) -> bool:
            return any(not (e <= ms or s >= me) for ms, me in matched_spans)

        def _record(g1: int, g2: int | None, s: int, e: int) -> None:
            if g1 > 20 or (g2 is not None and g2 > 25):
                return
            if g2 is not None and g2 < g1:
                return
            matched_spans.append((s, e))
            snippet = clause[:180]
            if is_pref:
                preferred_ranges.append((g1, g2, snippet))
            else:
                mandatory_ranges.append((g1, g2, snippet))

        # 1. Ranges first (e.g., "2-5 years", "0 to 2 years", "2 - 5+ years")
        for m in _RANGE_PAT.finditer(clause):
            if not has_exp_ctx and "experience" not in m.group(0).lower() and "exp" not in m.group(0).lower():
                continue
            _record(int(m.group(1)), int(m.group(2)), m.start(), m.end())
        # 2. Minimum / at least / requires N years
        for m in _MIN_PAT.finditer(clause):
            if _overlaps(m.start(), m.end()):
                continue
            _record(int(m.group(1)), None, m.start(), m.end())
        # 3. N+ years (only if not part of an already-captured range like "2-5+")
        for m in _PLUS_PAT.finditer(clause):
            if _overlaps(m.start(), m.end()):
                continue
            if not has_exp_ctx and "experience" not in m.group(0).lower() and "exp" not in m.group(0).lower():
                continue
            _record(int(m.group(1)), None, m.start(), m.end())
        # 4. Exact "N years of relevant/software experience"
        for m in _EXACT_PAT.finditer(clause):
            if _overlaps(m.start(), m.end()):
                continue
            _record(int(m.group(1)), None, m.start(), m.end())

    return {"mandatory": mandatory_ranges, "preferred": preferred_ranges}


def analyze_fresher_eligibility(title: str, description: str = "", experience_req: str = "") -> dict[str, Any]:
    """Full structured fresher analysis returning category, boolean, mandatory/preferred text, and clean evidence."""
    t = (title or "").strip()
    tl = t.lower()
    desc_clean = _clean_for_scan(description or "")
    full_text = f"{experience_req or ''}\n{desc_clean}"
    fl = full_text.lower()

    years = _extract_mandatory_preferred_years(full_text)
    mand = years["mandatory"]
    pref = years["preferred"]

    mand_max_lo = max((x[0] for x in mand), default=None)
    mand_str = ""
    if mand:
        best = max(mand, key=lambda x: (x[0], x[1] or x[0]))
        mand_str = f"{best[0]}-{best[1]} yrs" if best[1] is not None else f"{best[0]}+ yrs"
    pref_str = ""
    if pref:
        best_p = max(pref, key=lambda x: (x[0], x[1] or x[0]))
        pref_str = f"{best_p[0]}-{best_p[1]} yrs" if best_p[1] is not None else f"{best_p[0]}+ yrs"

    def _pack(cat: str, ok: bool, ev: str) -> dict[str, Any]:
        return {
            "fresher_category": cat,
            "is_fresher_friendly": ok,
            "mandatory_experience": mand_str,
            "preferred_experience": pref_str,
            "fresher_evidence": re.sub(r"\s+", " ", ev).strip()[:400],
            "experience_bucket_label": EXPERIENCE_BUCKET_LABELS.get(cat, "Experience unclear"),
        }

    # 1. Explicit Internship / Apprenticeship
    if re.search(r"\b(apprentice|apprenticeship)\b", tl):
        return _pack("apprenticeship", True, f"Title explicitly designates an apprenticeship: '{t}'.")
    if re.search(r"\b(intern|internship|co-?op)\b", tl) and not re.search(
        r"\b(internal|international|internet|manager|director|lead|recruiter|coordinator|program\s+manager|operations\s+manager)\b",
        tl,
    ):
        return _pack("internship", True, f"Title explicitly designates an internship: '{t}'.")

    # 2. Explicit Graduate Trainee / Management Trainee / Graduate Programme / New Grad / Freshers
    if re.search(
        r"\b(graduate\s+(?:engineer\s+)?trainee|management\s+trainee|\bget\b\s+trainee|trainee\s+software|trainee\s+engineer|software\s+trainee|engineer\s+trainee)\b",
        tl,
    ):
        if mand_max_lo is not None and mand_max_lo >= 3:
            worst = max(mand, key=lambda x: x[0])
            return _pack("experienced_only", False, f"Title mentions trainee, but mandatory JD requires {mand_str}: \"{worst[2]}\"")
        return _pack("graduate_trainee", True, f"Title specifies graduate/trainee role: '{t}'.")

    if re.search(
        r"\b(graduate\s+program(?:me)?|university\s+grad(?:uate)?|new\s+grad(?:uate)?|recent\s+grad(?:uate)?s?|campus\s+hire|early\s+career\s+program|rotational\s+program|fresh\s+graduates?)\b",
        f"{tl} {fl[:4000]}",
    ):
        if mand_max_lo is not None and mand_max_lo >= 3:
            worst = max(mand, key=lambda x: x[0])
            return _pack("experienced_only", False, f"Mentions graduate/fresh-grad programme, but mandates {mand_str}: \"{worst[2]}\"")
        return _pack("graduate_programme", True, "Posting explicitly targets fresh/recent graduates or a graduate programme.")

    if re.search(
        r"\b(freshers?|2025\s*(?:grad|batch|pass[\s\-]?out)|2026\s*(?:grad|batch|pass[\s\-]?out)|no\s+prior(?:\s+professional)?\s+experience(?:\s+required)?|zero\s+experience|entry[\s\-]?level\s+(?:role|position|opportunity|candidate))\b",
        f"{tl} {fl[:5000]}",
    ):
        if mand_max_lo is not None and mand_max_lo >= 3:
            worst = max(mand, key=lambda x: x[0])
            return _pack("experienced_only", False, f"Mentions fresher/entry-level but also mandates {mand_str}: \"{worst[2]}\"")
        return _pack("explicitly_fresher_friendly", True, "Posting explicitly accepts freshers, 2025–2026 graduates, or no prior experience.")

    # 3. Hard exclusion for Senior / Leadership / Mid-Senior titles
    sr_match = _SENIOR_TITLE_RE.search(t)
    if sr_match:
        return _pack("experienced_only", False, f"Title indicates experienced/senior/leadership level ('{sr_match.group(0)}').")

    # 4. Hard exclusion when ANY mandatory requirement demands 3+ years
    if mand_max_lo is not None and mand_max_lo >= 3:
        worst = max(mand, key=lambda x: x[0])
        return _pack("experienced_only", False, f"Mandatory experience requires {mand_str}: \"{worst[2]}\"")

    # 5. Mandatory 0 years / 0–1 / 0–2 / 1–2 years
    if mand:
        best = max(mand, key=lambda x: (x[0], x[1] or x[0]))
        if mand_max_lo == 0:
            if best[1] is None or best[1] == 0:
                return _pack("0_years", True, f"Requires 0 years: \"{best[2]}\"")
            if best[1] == 1:
                return _pack("0_1_years", True, f"Requires 0–1 years: \"{best[2]}\"")
            if best[1] == 2:
                return _pack("0_2_years", True, f"Requires 0–2 years: \"{best[2]}\"")
        if mand_max_lo == 1:
            if best[1] is not None and best[1] >= 3:
                return _pack("experienced_only", False, f"Mandatory range {mand_str} exceeds 0–2 yrs: \"{best[2]}\"")
            return _pack("0_2_years", True, f"Entry-level experience ({mand_str}): \"{best[2]}\"")
        if mand_max_lo == 2:
            # 2-3, 2-5, 2-8 or mandatory 2+ yrs are NOT fresher roles; exact 2 yrs without '+' is borderline 0-2
            if best[1] is not None and best[1] >= 3:
                return _pack("experienced_only", False, f"Mandatory range {mand_str} exceeds fresher target (0–2 yrs): \"{best[2]}\"")
            if re.search(r"\b(?:minimum|at\s+least|mandatory|must\s+have)\s+2\s*\+?|2\+", best[2], re.I):
                return _pack("experienced_only", False, f"Explicitly requires 2+ years: \"{best[2]}\"")
            return _pack("0_2_years", True, f"Accepts up to {mand_str}: \"{best[2]}\"")

    # 6. Entry-level / IC1 titles with NO 3+ yr mandate
    if re.search(
        r"\b(entry[\s\-]?level|fresher|new\s+grad|graduate\s+software|graduate\s+engineer|software\s+engineer\s+(?:i|1)\b|sde[\s\-]*(?:i|1)\b|swe[\s\-]*(?:i|1)\b|associate\s+software\s+engineer|trainee)\b",
        tl,
    ):
        return _pack("explicitly_fresher_friendly", True, f"Entry-level/IC1 title with no 3+ yr mandate: '{t}'.")

    # 7. Junior / Associate with NO 3+ yr mandate -> retain honestly as experience_unclear (do NOT discard!)
    if re.search(r"\b(junior|jr\.?|associate)\b", tl):
        if pref and max(x[0] for x in pref) >= 3:
            return _pack(
                "experience_unclear",
                False,
                f"Title says '{t}', preferred experience is {pref_str}; mandatory years unclear — retained for review.",
            )
        return _pack(
            "experience_unclear",
            False,
            f"Title says '{t}' with no mandatory 3+ yr requirement stated — retained for review.",
        )

    if len(desc_clean.strip()) < 120:
        return _pack("experience_unclear", False, "Job description missing or too short to verify experience — retained for review.")

    if pref and not mand:
        return _pack(
            "experience_unclear",
            False,
            f"Only preferred experience mentioned ({pref_str}); mandatory years unclear — retained for review.",
        )

    return _pack("experience_unclear", False, "No explicit mandatory experience requirement found — retained for review.")


def classify_fresher_eligibility(title: str, description: str = "", experience_req: str = "") -> tuple[str, bool]:
    """Backwards-compatible tuple wrapper returning (fresher_category, is_fresher_friendly)."""
    res = analyze_fresher_eligibility(title, description, experience_req)
    return res["fresher_category"], res["is_fresher_friendly"]


def classify_remote_eligibility(location: str, description: str = "", workplace_type: str = "") -> dict[str, Any]:
    """Strict remote country eligibility validation using actual vacancy location first."""
    loc = (location or "").strip()
    loc_l = loc.lower()
    desc_l = _clean_for_scan(description or "")[:5000].lower()
    wp_l = (workplace_type or "").lower()

    foreign_country_re = re.compile(
        r"\b(usa|u\.s\.a\.?|u\.s\.|us\s*only|united\s+states|san\s+francisco|new\s+york|seattle|austin|boston|chicago|atlanta|denver|los\s+angeles|miami|washington,?\s*dc|texas|california|"
        r"london|uk\b|united\s+kingdom|england|scotland|ireland|dublin|germany|berlin|munich|düsseldorf|frankfurt|hamburg|france|paris|netherlands|amsterdam|spain|madrid|barcelona|italy|poland|sweden|norway|denmark|switzerland|zurich|austria|vienna|belgium|portugal|europe|emea|eu\b|"
        r"canada|toronto|vancouver|montreal|north\s+america|australia|sydney|melbourne|brazil|mexico|latam|latin\s+america|japan|tokyo|singapore|korea|china|israel|tel\s+aviv|south\s+africa|nigeria)\b",
        re.I,
    )

    is_remote = (
        ("remote" in loc_l)
        or ("anywhere" in loc_l)
        or ("worldwide" in loc_l)
        or ("homeoffice" in loc_l)
        or ("remote" in wp_l)
        or ("telecommute" in wp_l)
    )

    has_india_loc = bool(INDIA_LOCATION_RE.search(loc_l))
    has_foreign_loc = bool(foreign_country_re.search(loc_l))

    if has_india_loc:
        return {
            "remote_eligibility": "india_eligible",
            "eligible_countries": "India" + (" (remote)" if is_remote else " (on-site/hybrid)"),
            "timezone_req": "IST" if "ist" in desc_l else "",
            "remote_evidence": f"Location explicitly lists India region: '{loc}'.",
        }

    if has_foreign_loc and not has_india_loc:
        return {
            "remote_eligibility": "country_restricted",
            "eligible_countries": loc[:200],
            "timezone_req": "",
            "remote_evidence": f"Location field restricts role outside India: '{loc}'.",
        }

    if not is_remote:
        return {
            "remote_eligibility": "eligibility_unclear" if not loc else "country_restricted",
            "eligible_countries": loc[:200],
            "timezone_req": "",
            "remote_evidence": f"Non-remote location '{loc}'." if loc else "No location specified.",
        }

    explicit_non_india_jd = re.compile(
        r"\b(us\s+only|united\s+states\s+only|u\.s\.\s+only|must\s+(?:reside|be\s+located|live)\s+in\s+(?:the\s+)?(?:us|u\.s\.|united\s+states|uk|canada|europe|eu|emea|germany)|authorized\s+to\s+work\s+in\s+the\s+(?:us|u\.s\.|united\s+states|uk|eu)|americas\s+only|north\s+america\s+only|emea\s+only|europe\s+only|latam\s+only)\b",
        re.I,
    )
    m_restrict = explicit_non_india_jd.search(desc_l)
    if m_restrict:
        return {
            "remote_eligibility": "country_restricted",
            "eligible_countries": "Restricted outside India",
            "timezone_req": "",
            "remote_evidence": f"JD restricts residency/authorization: '{m_restrict.group(0)}'.",
        }

    m_ind = re.search(
        r"\b(remote\s+(?:from|in)\s+india|anywhere\s+in\s+india|hiring\s+in\s+india|open\s+to\s+(?:candidates|applicants)\s+(?:in|from|residing\s+in)\s+india|india[\s\-]+remote)\b",
        desc_l,
    )
    if m_ind:
        return {
            "remote_eligibility": "india_eligible",
            "eligible_countries": "India",
            "timezone_req": "IST" if "ist" in desc_l else "",
            "remote_evidence": f"JD explicitly permits India: '{m_ind.group(0)}'.",
        }

    if re.search(r"\b(anywhere\s+in\s+the\s+world|worldwide|remote\s*[-–/]\s*global)\b", loc_l):
        return {
            "remote_eligibility": "worldwide_remote",
            "eligible_countries": "Worldwide (stated in location)",
            "timezone_req": "",
            "remote_evidence": f"Location explicitly states '{loc}'.",
        }

    m_ww = re.search(
        r"\b(hire\s+(?:globally|worldwide|from\s+anywhere)|work\s+from\s+anywhere(?:\s+in\s+the\s+world)?|fully\s+remote,?\s+(?:worldwide|global|anywhere)|open\s+to\s+candidates\s+worldwide|distributed\s+across\s+(?:all\s+)?time\s?zones)\b",
        desc_l,
    )
    if m_ww:
        tz = re.search(r"\b(utc[+\-]\d+|gmt[+\-]\d+|ist|est|pst|cet)\b", desc_l, re.I)
        return {
            "remote_eligibility": "worldwide_remote",
            "eligible_countries": "Worldwide (hiring evidence in JD)",
            "timezone_req": tz.group(0).upper() if tz else "",
            "remote_evidence": f"JD explicitly states global hiring: '{m_ww.group(0)}'.",
        }

    if re.search(r"\b(apac|asia[\s\-]pacific|remote[\s,\-/(]*asia)\b", loc_l) or re.search(
        r"\b(hiring\s+in\s+apac|open\s+to\s+apac|based\s+in\s+(?:asia|apac))\b", desc_l
    ):
        return {
            "remote_eligibility": "asia_eligible",
            "eligible_countries": "Asia / APAC",
            "timezone_req": "",
            "remote_evidence": "Posting specifies Asia / APAC remote eligibility.",
        }

    return {
        "remote_eligibility": "eligibility_unclear",
        "eligible_countries": "",
        "timezone_req": "",
        "remote_evidence": f"Remote location '{loc}' does not specify eligible countries.",
    }


def parse_salary_lpa(salary_text: str) -> tuple[float | None, float | None, str]:
    """Parse INR LPA or USD salary ranges ONLY when explicitly stated."""
    s = (salary_text or "").strip()
    if not s:
        return None, None, ""
    if "₹" in s or re.search(r"\b(inr|rs\.?|lpa|lakhs?)\b", s, re.I):
        nums = [float(x.replace(",", "")) for x in re.findall(r"\d+(?:\.\d+)?", s)]
        if nums and ("lpa" in s.lower() or "lakh" in s.lower()):
            return nums[0], (nums[1] if len(nums) > 1 else nums[0]), "INR"
        return None, None, "INR"
    if "$" in s or "usd" in s.lower():
        nums = [float(x.replace(",", "")) for x in re.findall(r"\d[\d,]*(?:\.\d+)?", s)]
        if nums:
            return nums[0], (nums[1] if len(nums) > 1 else nums[0]), "USD"
    return None, None, ""


def detect_company_region(name: str, domain: str = "", official_website: str = "", sample_locations: list[str] | None = None) -> str:
    """Classify a company's primary region strictly from its actual hiring locations."""
    locs = " ".join(sample_locations or []).lower()
    if "tumakuru" in locs or "tumkur" in locs:
        return "tumakuru"
    if "bengaluru" in locs or "bangalore" in locs:
        return "bengaluru"
    if "karnataka" in locs:
        return "karnataka"
    if "india" in locs or (domain or "").endswith(".in"):
        return "india_remote"
    return "worldwide_remote"
