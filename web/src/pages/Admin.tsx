// Admin overview (only the admin): numbers for today and every sign-in attempt.
// Accounts themselves are managed on the People page (/admin/people).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { api, type LoginEvent, type User } from '../api';
import SiteHeader from '../components/SiteHeader';
import AdminNav from '../components/AdminNav';
import { exact, panel, when } from '../admin';

export default function Admin() {
  const [users, setUsers] = useState<User[]>([]);
  const [logins, setLogins] = useState<LoginEvent[]>([]);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    api.adminListUsers().then(setUsers);
    api.adminListLogins().then(setLogins);
  }, []);

  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const total = users.reduce((n, u) => n + u.usedToday, 0);
  const signInsToday = logins.filter((l) => l.ok && l.at >= startOfToday).length;
  const shown = showAll ? logins : logins.slice(0, 12);

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <motion.main initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="mx-auto max-w-[1040px] space-y-6 px-4 pb-20 pt-28 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="display text-[32px] leading-tight">Admin</h1>
            <p className="mt-1 text-ink-2">Today's numbers and who has signed in.</p>
          </div>
          <AdminNav />
        </div>

        {/* Today */}
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: 'Messages today', value: total },
            { label: 'Sign-ins today', value: signInsToday },
          ].map((s) => (
            <div key={s.label} className={`${panel} p-5`}>
              <p className="display text-[32px] leading-none tabular-nums">{s.value}</p>
              <p className="mt-2 text-sm text-ink-3">{s.label}</p>
            </div>
          ))}
          <Link to="/admin/people" className={`${panel} tx block p-5 hover:border-line-strong`}>
            <p className="display text-[32px] leading-none tabular-nums">{users.length}</p>
            <p className="mt-2 flex items-center justify-between gap-2 text-sm text-ink-3">
              People
              <span className="flex items-center gap-1 font-medium text-accent-ink">Manage <ArrowRight size={14} /></span>
            </p>
          </Link>
        </div>

        {/* Every sign-in attempt, newest first */}
        <section className={`${panel} overflow-hidden`} aria-labelledby="logins">
          <div className="flex items-baseline justify-between gap-3 px-5 pb-2 pt-5">
            <h2 id="logins" className="font-medium">Recent sign-ins</h2>
            <p className="text-sm text-ink-3">{logins.length} recorded</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-ink-3">
                <tr>
                  <th className="px-5 py-2 font-normal">Name</th>
                  <th className="px-3 py-2 font-normal">When</th>
                  <th className="px-3 py-2 font-normal">Device</th>
                  <th className="px-5 py-2 text-right font-normal">Result</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.id} className="border-t border-line">
                    <td className="px-5 py-3 font-medium">{l.username}</td>
                    <td className="px-3 py-3 text-ink-2" title={exact(l.at)}>{when(l.at)}</td>
                    <td className="px-3 py-3 text-ink-2">{l.device}</td>
                    <td className="px-5 py-3 text-right">
                      {l.ok ? (
                        <span className="inline-flex items-center gap-1.5 text-ink-2"><span className="h-1.5 w-1.5 rounded-full bg-success" /> Signed in</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-danger"><span className="h-1.5 w-1.5 rounded-full bg-danger" /> Failed</span>
                      )}
                    </td>
                  </tr>
                ))}
                {logins.length === 0 && (
                  <tr className="border-t border-line"><td colSpan={4} className="px-5 py-6 text-center text-ink-3">No sign-ins yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {logins.length > 12 && (
            <div className="border-t border-line px-5 py-3">
              <button type="button" onClick={() => setShowAll((s) => !s)} className="tx rounded text-sm font-medium text-accent-ink hover:underline">
                {showAll ? 'Show fewer' : `Show all ${logins.length}`}
              </button>
            </div>
          )}
        </section>
      </motion.main>
    </div>
  );
}
