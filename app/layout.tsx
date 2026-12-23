import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'JobPilot — Career command center', description: 'Local-first job discovery and career management' };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
