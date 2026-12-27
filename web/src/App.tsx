import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useAuth } from './hooks/useAuth';
import { useSettings } from './hooks/useSettings';
import Background from './three/Background';
import Landing from './pages/Landing';

// Other pages are loaded only when visited.
const Auth = lazy(() => import('./pages/Auth'));
const Chat = lazy(() => import('./pages/Chat'));
const Admin = lazy(() => import('./pages/Admin'));
const People = lazy(() => import('./pages/People'));
const About = lazy(() => import('./pages/About'));

// Only logged-in users get through (optionally: only admins).
function Protected({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/chat" replace />;
  return <>{children}</>;
}

export default function App() {
  const location = useLocation();
  const { loading } = useAuth();
  const { reduceMotion } = useSettings();

  return (
    // One easing for the whole app; "Reduce motion" turns movement off everywhere
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
      <Background />
      {/* A short cross-fade between pages */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={location.pathname.split('/')[1] || 'home'}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <Suspense fallback={null}>
            {!loading && (
              <Routes location={location}>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Auth mode="login" />} />
                <Route path="/signup" element={<Auth mode="signup" />} />
                <Route path="/chat/:id?" element={<Protected><Chat /></Protected>} />
                <Route path="/about" element={<Protected><About /></Protected>} />
                <Route path="/admin" element={<Protected admin><Admin /></Protected>} />
                <Route path="/admin/people" element={<Protected admin><People /></Protected>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            )}
          </Suspense>
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  );
}
