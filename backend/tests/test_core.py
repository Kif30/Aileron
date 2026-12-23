from sqlalchemy import create_engine, select, func
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient
from io import BytesIO
from datetime import datetime,timedelta,timezone
import asyncio
import pytest

from app import main

@pytest.fixture
def client(monkeypatch):
    engine=create_engine('sqlite://',connect_args={'check_same_thread':False},poolclass=StaticPool)
    main.Base.metadata.create_all(engine)
    monkeypatch.setattr(main,'Session',sessionmaker(engine,expire_on_commit=False))
    with TestClient(main.app) as test_client:
        yield test_client
    engine.dispose()

def test_description_fingerprint_is_normalized():
    assert main.fingerprint('Python Engineer','Acme','Build  models\nusing Python') == main.fingerprint('python engineer','acme','Build models using PYTHON')

def test_duplicate_job_is_deduplicated_and_notified_once(client):
    with main.Session() as db:
        values=('Python Developer','Acme','Bengaluru','Python SQL','https://jobs.example/1','greenhouse','board-1')
        assert main.upsert_job(db,*values) is True
        db.commit()
        assert main.upsert_job(db,*values) is False
        db.commit()
        assert db.scalar(select(func.count()).select_from(main.Job))==1
        assert db.scalar(select(func.count()).select_from(main.Notification))==1

def test_changed_posting_is_updated_in_place(client):
    with main.Session() as db:
        first=('Python Developer','Acme','Bengaluru','Python','https://jobs.example/1','greenhouse','job-1','','','',None)
        assert main.upsert_job_detailed(db,first)=='new';db.commit()
        changed=('Senior Python Developer','Acme','Remote India','Python SQL','https://jobs.example/1','greenhouse','job-1','Full-time','','Remote',None)
        assert main.upsert_job_detailed(db,changed)=='updated';db.commit()
        saved=db.scalar(select(main.Job).where(main.Job.source_id=='job-1'))
        assert saved.title=='Senior Python Developer' and saved.location=='Remote India' and saved.employment_type=='Full-time'
        assert db.scalar(select(func.count()).select_from(main.Job))==1

def test_board_detection_handles_provider_links_and_workday():
    assert main.ats_board_identity('https://company.example/careers','<a href="https://jobs.lever.co/acme">Careers</a>')==('lever','acme')
    assert main.ats_board_identity('https://jobs.ashbyhq.com/example/abc')==('ashby','example')
    assert main.ats_board_identity('https://acme.wd5.myworkdayjobs.com/en-US/Jobs')==('workday','en-US/Jobs')

def test_global_discovery_reports_missing_provider_and_still_scans(client,monkeypatch):
    monkeypatch.delenv('COMPANY_SEARCH_KEY',raising=False);monkeypatch.delenv('BING_SEARCH_KEY',raising=False);monkeypatch.delenv('COMPANY_SEARCH_URL',raising=False)
    async def fake_scan():return {'jobs_fetched':7,'new_jobs':2,'updated_jobs':1,'errors':[]}
    monkeypatch.setattr(main,'scan',fake_scan)
    result=client.post('/api/discovery/run').json()
    assert result['discovery']['provider']=='not_configured'
    assert result['ingestion']['jobs_fetched']==7

def test_discovery_health_exposes_database_and_next_run(client):
    result=client.get('/api/discovery/health')
    assert result.status_code==200
    health=result.json()
    assert health['jobs_open']==0 and health['jobs_stored']==0
    assert 'next_scheduled_scan' in health and 'connector_health' in health

def test_profile_matching_and_document_exports(client):
    client.put('/api/profile',json={'name':'Test Candidate','email':'test@example.com','skills':['python','sql']})
    with main.Session() as db:
        job=main.Job(source_id='test-board-1',title='Python Developer',company='Acme',location='Bengaluru, India',description='Python and SQL are required.',url='https://jobs.example/1',ats='greenhouse',fingerprint=main.fingerprint('Python Developer','Acme','Python and SQL are required.'))
        db.add(job);db.commit();job_id=job.id
    result=client.get('/api/matches').json()['items'][0]
    assert result['score']>=75
    assert result['matched_skills']==['python','sql']
    assert client.get(f'/api/jobs/{job_id}/resume.docx').headers['content-type'].startswith('application/vnd.openxmlformats')
    assert client.get(f'/api/jobs/{job_id}/resume.pdf').headers['content-type']=='application/pdf'
    assert client.post(f'/api/jobs/{job_id}/cover-letter').status_code==200

@pytest.mark.parametrize('kind',['docx','pdf'])
def test_resume_upload_extracts_and_persists_contact_and_skills(client,kind):
    content=BytesIO()
    if kind=='docx':
        from docx import Document
        document=Document();document.add_paragraph('Asha Example');document.add_paragraph('asha@example.com');document.add_paragraph('Python and SQL developer')
        document.save(content);filename='resume.docx'
    else:
        from reportlab.pdfgen import canvas
        pdf=canvas.Canvas(content);pdf.drawString(60,760,'Asha Example');pdf.drawString(60,740,'asha@example.com');pdf.drawString(60,720,'Python and SQL developer');pdf.save();filename='resume.pdf'
    response=client.post('/api/resumes',files={'file':(filename,content.getvalue())})
    assert response.status_code==200,response.text
    assert response.json()['extracted']['emails']==['asha@example.com']
    assert set(response.json()['extracted']['skills'])=={'python','sql'}
    assert client.get('/api/profile').json()['profile']['email']=='asha@example.com'

def test_overdue_daily_scan_is_recovered(client,monkeypatch):
    with main.Session() as db:
        run=db.scalar(select(main.ScanRun).order_by(main.ScanRun.started.desc()).limit(1))
        run.started=datetime.now(timezone.utc)-timedelta(days=2);db.commit()
    calls=[]
    async def fake_scan():calls.append(True)
    monkeypatch.setattr(main,'scan',fake_scan)
    asyncio.run(main.scheduled_scan())
    assert calls==[True]
