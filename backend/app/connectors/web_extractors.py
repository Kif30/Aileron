"""Public career-site fallbacks: JSON-LD JobPosting, XML sitemaps, RSS/Atom feeds, HTML."""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from urllib.parse import urljoin, urlparse

import feedparser
from bs4 import BeautifulSoup

from app.connectors.ats_providers import _enrich_job
from app.connectors.base import ConnectorResult, NormalizedJob, fetch_with_retries, is_allowed_by_robots
from app.normalize import parse_posted


def extract_jsonld_jobs(html: str, company_name: str, page_url: str) -> list[NormalizedJob]:
    """Extract schema.org JobPosting structured data from HTML."""
    soup = BeautifulSoup(html or "", "html.parser")
    jobs: list[NormalizedJob] = []

    def handle_obj(obj: dict) -> None:
        typ = obj.get("@type")
        if isinstance(typ, list):
            is_job = "JobPosting" in typ
        else:
            is_job = typ == "JobPosting"
        if not is_job:
            return
        title = str(obj.get("title") or "").strip()
        if not title:
            return
        link = str(obj.get("url") or obj.get("sameAs") or page_url)
        if link.startswith("/"):
            link = urljoin(page_url, link)
        loc_obj = obj.get("jobLocation")
        loc = ""
        if isinstance(loc_obj, list) and loc_obj:
            loc_obj = loc_obj[0]
        if isinstance(loc_obj, dict):
            addr = loc_obj.get("address") or {}
            if isinstance(addr, dict):
                parts = [addr.get("addressLocality"), addr.get("addressRegion"), addr.get("addressCountry")]
                loc = ", ".join(str(p) for p in parts if p)
        wp = "Remote" if "TELECOMMUTE" in str(obj.get("jobLocationType") or "").upper() else ""
        salary = ""
        base_sal = obj.get("baseSalary")
        if isinstance(base_sal, dict):
            val = base_sal.get("value")
            if isinstance(val, dict):
                salary = f"{base_sal.get('currency', '')} {val.get('minValue', '')}-{val.get('maxValue', '')} {val.get('unitText', '')}".strip()
            elif val:
                salary = f"{base_sal.get('currency', '')} {val}".strip()
        emp = obj.get("employmentType")
        if isinstance(emp, list):
            emp = ", ".join(str(x) for x in emp)
        jid = obj.get("identifier")
        if isinstance(jid, dict):
            jid = jid.get("value")
        jobs.append(
            _enrich_job(
                source_id=f"jsonld:{urlparse(page_url).hostname}:{jid or link}",
                title=title,
                company=company_name,
                url=link,
                apply_url=link,
                location=loc,
                workplace_explicit=wp,
                employment_type=str(emp or ""),
                description_raw=str(obj.get("description") or ""),
                salary_explicit=salary,
                posted_at=parse_posted(obj.get("datePosted")),
                ats="jsonld",
                original_source=page_url,
            )
        )

    for script in soup.find_all("script", type="application/ld+json"):
        raw = script.string or script.get_text() or ""
        if not raw.strip():
            continue
        try:
            data = json.loads(raw)
        except ValueError:
            continue
        if isinstance(data, dict):
            if "@graph" in data and isinstance(data["@graph"], list):
                for item in data["@graph"]:
                    if isinstance(item, dict):
                        handle_obj(item)
            else:
                handle_obj(data)
        elif isinstance(data, list):
            for item in data:
                if isinstance(item, dict):
                    handle_obj(item)
    return jobs


async def fetch_rss_or_atom(company_name: str, url: str) -> ConnectorResult:
    """Parse RSS or Atom job feed if publicly accessible."""
    if not await is_allowed_by_robots(url):
        raise RuntimeError(f"Blocked by robots.txt: {url}")
    resp, retries = await fetch_with_retries("GET", url, timeout=15.0, max_attempts=2)
    feed = feedparser.parse(resp.text)
    if not feed.entries:
        return ConnectorResult(jobs=[], ats="rss", method="rss_atom", retries=retries)
    jobs: list[NormalizedJob] = []
    for entry in feed.entries[:100]:
        title = str(entry.get("title") or "").strip()
        link = str(entry.get("link") or "").strip()
        if not title or not link:
            continue
        desc = str(entry.get("summary") or entry.get("description") or "")
        jobs.append(
            _enrich_job(
                source_id=f"rss:{entry.get('id') or link}",
                title=title,
                company=company_name,
                url=link,
                apply_url=link,
                location=str(entry.get("location") or ""),
                description_raw=desc,
                posted_at=parse_posted(entry.get("published") or entry.get("updated")),
                ats="rss",
                original_source=url,
            )
        )
    return ConnectorResult(jobs=jobs, ats="rss", method="rss_atom", retries=retries)


async def fetch_sitemap_jobs(company_name: str, base_url: str) -> ConnectorResult:
    """Inspect sitemap.xml for job URLs and extract JSON-LD JobPosting metadata."""
    parsed = urlparse(base_url)
    sitemap_url = f"{parsed.scheme}://{parsed.netloc}/sitemap.xml"
    if not await is_allowed_by_robots(sitemap_url):
        return ConnectorResult(jobs=[], ats="sitemap", method="xml_sitemap")
    try:
        resp, retries = await fetch_with_retries("GET", sitemap_url, timeout=12.0, max_attempts=1)
    except RuntimeError:
        return ConnectorResult(jobs=[], ats="sitemap", method="xml_sitemap")
    if "<url" not in resp.text[:2000]:
        return ConnectorResult(jobs=[], ats="sitemap", method="xml_sitemap", retries=retries)
    try:
        root = ET.fromstring(resp.text)
    except ET.ParseError:
        return ConnectorResult(jobs=[], ats="sitemap", method="xml_sitemap", retries=retries)
    job_urls: list[str] = []
    for elem in root.iter():
        if elem.tag.endswith("loc") and elem.text:
            u = elem.text.strip()
            if re.search(r"/(jobs?|careers?|openings?|positions?|roles?)/[^/]+", u, re.I):
                job_urls.append(u)
    jobs: list[NormalizedJob] = []
    for jurl in job_urls[:12]:
        try:
            jr, _ = await fetch_with_retries("GET", jurl, timeout=10.0, max_attempts=1)
            jobs.extend(extract_jsonld_jobs(jr.text, company_name, jurl))
        except RuntimeError:
            continue
    return ConnectorResult(jobs=jobs, ats="sitemap", method="xml_sitemap", retries=retries)


async def fetch_html_careers(company_name: str, careers_url: str) -> ConnectorResult:
    """Extract jobs from public HTML career pages using JSON-LD or permitted links."""
    if not await is_allowed_by_robots(careers_url):
        raise RuntimeError(f"Blocked by robots.txt: {careers_url}")
    resp, retries = await fetch_with_retries("GET", careers_url, timeout=18.0, max_attempts=2)
    html = resp.text[:600000]
    jsonld = extract_jsonld_jobs(html, company_name, str(resp.url))
    if jsonld:
        return ConnectorResult(jobs=jsonld, ats="jsonld", method="html_jsonld", retries=retries)

    # Check if the HTML advertises an RSS/Atom job feed
    soup = BeautifulSoup(html, "html.parser")
    for link in soup.find_all("link", rel="alternate"):
        typ = (link.get("type") or "").lower()
        href = link.get("href") or ""
        if href and ("rss" in typ or "atom" in typ or "xml" in typ):
            feed_url = urljoin(str(resp.url), href)
            try:
                feed_res = await fetch_rss_or_atom(company_name, feed_url)
                if feed_res.jobs:
                    return feed_res
            except RuntimeError:
                pass

    return ConnectorResult(
        jobs=[],
        ats="html",
        method="html_inspect",
        retries=retries,
        error="No JSON-LD JobPosting or public ATS feed found on this career page.",
    )
