import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { AileronLogo } from '@/components/brand/AileronLogo';
import { BackgroundScene } from '@/components/atmosphere/AileronAtmosphere';

export default function PrivacyPage() {
  return (
    <div className="relative min-h-screen bg-[#111112] text-[#F4F1ED]">
      <BackgroundScene scene="settings" />
      <header className="relative z-10 border-b border-[#393539] bg-[#19191B]/90 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/login">
            <AileronLogo variant="topbar" />
          </Link>
          <Link href="/login" className="jp-button secondary !min-h-[32px] !px-3.5">
            <ArrowLeft size={13} /> Back to Log In
          </Link>
        </div>
      </header>
      <main className="relative z-10 max-w-3xl mx-auto px-6 py-12 space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#393539] bg-[#252426] px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#F06B68]">
          <ShieldCheck size={12} /> Local-First Privacy
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F1ED]">Privacy Policy</h1>
        <p className="text-sm text-[#B9B2AF] leading-relaxed">
          Aileron is designed as a local-first career intelligence workspace. Your resumes, saved jobs, applications, notes, and AI conversations are stored locally in your workspace database and are never transmitted to third-party cloud AI services.
        </p>
        <section className="space-y-4 text-sm text-[#C9C1BE] leading-relaxed border-t border-[#393539] pt-6">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">1. Account &amp; Authentication Data</h2>
            <p>Email/password credentials are stored strictly as memory-hard salted scrypt hashes. Session tokens and password reset tokens are stored exclusively as SHA-256 hashes inside HttpOnly cookies. When optional Google, GitHub, or Microsoft OAuth is configured, Aileron stores only the provider subject identifier, display name, verified email, and avatar URL.</p>
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">2. Resumes &amp; Candidate Profile</h2>
            <p>Uploaded PDF and DOCX resumes are parsed locally on your machine. Keyword optimization and local AI analysis (Ollama) never send personal data to external APIs.</p>
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">3. Public Career Discovery</h2>
            <p>When scanning official company career boards and public directories, Aileron sends polite read-only HTTP requests respecting robots.txt and rate limits without transmitting your personal account credentials.</p>
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">4. Control &amp; Deletion</h2>
            <p>You may log out at any time to revoke your active session immediately, and you retain full ownership over your local database file and uploaded files.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
