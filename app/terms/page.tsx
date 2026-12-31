import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import { AileronLogo } from '@/components/brand/AileronLogo';
import { BackgroundScene } from '@/components/atmosphere/AileronAtmosphere';

export default function TermsPage() {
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
          <FileText size={12} /> Terms of Use
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F1ED]">Terms of Service</h1>
        <p className="text-sm text-[#B9B2AF] leading-relaxed">
          By creating an Aileron account, you agree to use the platform responsibly for legitimate career discovery, tracking, and truthful resume preparation.
        </p>
        <section className="space-y-4 text-sm text-[#C9C1BE] leading-relaxed border-t border-[#393539] pt-6">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">1. Truthful Career Representations</h2>
            <p>Aileron&rsquo;s match estimates and keyword suggestions are internal guidance — never claimed employer ATS scores. Always review generated materials and official job listings before applying externally.</p>
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">2. Account Responsibility</h2>
            <p>You are responsible for keeping your password confidential and verifying your external job applications directly on employer websites.</p>
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">3. Permitted Sources &amp; Compliance</h2>
            <p>Aileron honors robots.txt, rate limits, and employer access controls. You must not use the software to bypass authentication, CAPTCHAs, or third-party terms of service.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
