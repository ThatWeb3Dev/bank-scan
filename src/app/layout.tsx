import type { Metadata, Viewport } from 'next';
import '../ui/style.css';
export const metadata: Metadata = { title: 'Bank Scan: India banking cyber intelligence', description: 'Publicly reported security incidents at Indian banks, with sources, verification status and history.' };
export const viewport: Viewport = { themeColor: '#dce6de', width: 'device-width', initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: "try{document.documentElement.dataset.look=JSON.parse(localStorage.getItem('bankscan:prefs')||'{}').theme==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.look='light'}" }} /><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Latin:wdth,wght@75..125,300..700&family=Martian+Mono:wdth,wght@75..112.5,300..600&display=swap" /></head><body>{children}</body></html>;
}
