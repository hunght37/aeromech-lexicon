import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import 'katex/dist/katex.min.css';
import { THEME_COOKIE_NAME } from '@/core/types';
import './globals.css';

export const metadata: Metadata = {
  title: 'AeroMech Lexicon — Cơ khí & Hàng không SRS',
  description:
    'Ứng dụng flashcard ôn tập ngắt quãng SM-2 cho tiếng Anh chuyên ngành Cơ khí & Hàng không – Vũ trụ, hỗ trợ KaTeX, SQLite cục bộ và nhập/xuất Excel.',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.JSX.Element> {
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get(THEME_COOKIE_NAME)?.value;
  const isDark = themeCookie === 'dark';

  return (
    <html lang="vi" className={isDark ? 'dark' : undefined} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Inter:wght@400;500&family=JetBrains+Mono:wght@400;500;600&family=Lora:ital,wght@0,500;0,600;0,700;1,400&family=Noto+Sans:wght@400;500&display=swap"
        />
      </head>
      <body className="font-sans antialiased bg-canvas text-ink">
        {children}
      </body>
    </html>
  );
}
