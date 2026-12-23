"""Live read-only checks of one public company board per supported ATS."""
import asyncio
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from sqlalchemy import create_engine,select,func
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app import main as jobpilot
from app.main import Company, fetch_board

BOARDS=[
    ('Greenhouse','Stripe','https://boards.greenhouse.io/stripe','greenhouse'),
    ('Lever','Palantir','https://jobs.lever.co/palantir','lever'),
    ('Ashby','Ashby','https://jobs.ashbyhq.com/ashby','ashby'),
]

async def run_checks():
    failed=0
    snapshots=[]
    for label,name,url,ats in BOARDS:
        company=Company(name=name,careers_url=url,ats=ats)
        try:
            jobs=await fetch_board(company)
            print(f'{label}: OK, {len(jobs)} postings')
            if not jobs: failed+=1
            if jobs:
                row=jobs[0]
                print(f'  sample={row[0]!r}; location={row[2]!r}; official_url={row[4]}')
                snapshots.append(jobs)
        except Exception as error:
            failed+=1;print(f'{label}: FAILED: {error}')
    if failed: raise SystemExit(f'{failed} live public ATS check(s) failed')
    engine=create_engine('sqlite://',connect_args={'check_same_thread':False},poolclass=StaticPool);jobpilot.Base.metadata.create_all(engine);jobpilot.Session=sessionmaker(engine,expire_on_commit=False)
    added=0
    for listings in snapshots:
        with jobpilot.Session() as db:
            for listing in listings:
                if jobpilot.upsert_job_detailed(db,listing)=='new':added+=1
            db.commit()
    total=jobpilot.Session().scalar(select(func.count()).select_from(jobpilot.Job))
    before=total
    with jobpilot.Session() as db:
        for listings in snapshots:
            for listing in listings:jobpilot.upsert_job_detailed(db,listing)
        db.commit()
    after=jobpilot.Session().scalar(select(func.count()).select_from(jobpilot.Job))
    print(f'In-memory integration persistence: {total} jobs saved; repeat scan totals {after} (new after first pass: 0)')
    if not added or before!=after:raise SystemExit('ATS persistence or repeat-scan deduplication failed')
    engine.dispose()

if __name__=='__main__':asyncio.run(run_checks())
