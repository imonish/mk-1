// About (logged-in only). The ONLY place the phone number appears.
import { motion } from 'framer-motion';
import { Mail, Phone } from 'lucide-react';
import { CODING_BACKUP_NAME, DAILY_LIMIT, IMAGE_MODEL_NAME, MODEL_NAME, OWNER, TRANSLATION_MODEL_NAME } from '../config';
import SiteHeader from '../components/SiteHeader';
import { Mark } from '../components/Logo';

const facts = [
  { term: 'The models', text: `${MODEL_NAME} for everyday reasoning and, with “Coding” picked, for code (${CODING_BACKUP_NAME} steps in when it's busy). “Translation” uses ${TRANSLATION_MODEL_NAME} (English and 36 languages, including Hindi), and “AI Image” draws with ${IMAGE_MODEL_NAME}. All run on free NVIDIA trial APIs.` },
  { term: 'What it is', text: 'A small, private chat AI that reasons step by step, made for a few close friends.' },
  { term: 'Daily limit', text: `${DAILY_LIMIT} messages for each person, reset every night at 12:00 AM.` },
  { term: 'Please note', text: "Chats may be logged. Don't share passwords or private information." },
];

export default function About() {
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <motion.main initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="mx-auto max-w-[720px] px-4 pb-20 pt-32 sm:px-6">
        <Mark size={36} className="text-accent" />
        <h1 className="display mt-6 text-[clamp(2rem,5vw,2.75rem)] leading-tight">About MK-1</h1>
        <p className="mt-2 text-[17px] text-ink-2">Reasoning, by Monish.</p>

        <dl className="mt-10 divide-y divide-line rounded-2xl border border-line bg-surface shadow-[var(--shadow-sm)]">
          {facts.map((f) => (
            <div key={f.term} className="grid gap-1 px-5 py-4 sm:grid-cols-[160px_1fr] sm:gap-6">
              <dt className="text-sm text-ink-3">{f.term}</dt>
              <dd className="text-[15px] text-ink">{f.text}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="maker" className="mt-6 flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-raised font-display text-xl font-medium text-ink" aria-hidden="true">M</span>
          <div className="min-w-0 flex-1">
            <h2 id="maker" className="text-lg font-medium">{OWNER.name}</h2>
            <p className="text-sm text-ink-3">Made MK-1 and runs it.</p>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            {OWNER.email && (
              <a href={`mailto:${OWNER.email}`} className="tx flex items-center gap-2 rounded text-ink-2 hover:text-ink">
                <Mail size={15} strokeWidth={1.75} className="text-ink-3" /> {OWNER.email}
              </a>
            )}
            {OWNER.phone && (
              <a href={`tel:${OWNER.phone}`} className="tx flex items-center gap-2 rounded text-ink-2 hover:text-ink">
                <Phone size={15} strokeWidth={1.75} className="text-ink-3" /> {OWNER.phone}
              </a>
            )}
          </div>
        </section>
      </motion.main>
    </div>
  );
}
