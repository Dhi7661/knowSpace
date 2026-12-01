import type { Metadata } from 'next';
import { Manrope, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { KnowSpaceProvider } from '@/components/KnowSpaceProvider';
import { AuthProvider } from '@/components/AuthProvider';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'KnowSpace AI — Citation-Grounded Knowledge Workspace',
  description:
    'Organize documents in workspaces, ask citation-backed AI questions, generate summaries, quizzes, flashcards, and compare reports.',
  openGraph: {
    title: 'KnowSpace AI — Citation-Grounded Knowledge Workspace',
    description:
      'Organize documents in workspaces, ask citation-backed AI questions, generate summaries, quizzes, flashcards, and compare reports.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'KnowSpace AI — Citation-Grounded Knowledge Workspace',
    description:
      'Organize documents in workspaces, ask citation-backed AI questions, generate summaries, quizzes, flashcards, and compare reports.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body suppressHydrationWarning className="bg-surface text-on-surface font-body antialiased">
        <AuthProvider>
          <KnowSpaceProvider>{children}</KnowSpaceProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
