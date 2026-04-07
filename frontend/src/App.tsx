import { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Layout, Sidebar, MainContent } from '@/components/layout';
import { Dashboard } from '@/pages/dashboard';
import { Projects } from '@/pages/projects';
import { ProjectDetail } from '@/pages/projects/detail';
import { Agents } from '@/pages/agents';
import { Chat } from '@/pages/chat';
import { Research } from '@/pages/research';
import { Activity } from '@/pages/activity';
import { Commands } from '@/pages/commands';
import { Settings } from '@/pages/settings';
import { Swarm } from '@/pages/swarm';
import { Voice } from '@/pages/voice';
import { Kimi } from '@/pages/kimi';
import { Maestro } from '@/pages/maestro';
import { Login } from '@/pages/login';
import { getToken, verifyToken } from '@/lib/api';
import { IdleTimeout } from '@/components/IdleTimeout';
import { ToastContainer } from '@/components/ui/toast';

function AuthGuard({ children }: { children: React.ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setChecking(false);
      setAuthed(false);
      return;
    }
    verifyToken().then((valid) => {
      setAuthed(valid);
      setChecking(false);
    });
  }, [location.pathname]);

  if (checking) {
    return (
      <div className="h-screen w-screen bg-black flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-white/20 border-t-blue-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (!authed) {
    return <Navigate to="/login" replace />;
  }

  return (
    <>
      <IdleTimeout />
      {children}
    </>
  );
}

function App() {
  return (
    <>
      <ToastContainer />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/*"
          element={
            <AuthGuard>
              <Layout>
                <Sidebar />
                <MainContent>
                  <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/projects" element={<Projects />} />
                    <Route path="/projects/:id" element={<ProjectDetail />} />
                    <Route path="/agents" element={<Agents />} />
                    <Route path="/chat" element={<Chat />} />
                    <Route path="/voice" element={<Voice />} />
                    <Route path="/research" element={<Research />} />
                    <Route path="/kimi" element={<Kimi />} />
                    <Route path="/swarm" element={<Swarm />} />
                    <Route path="/activity" element={<Activity />} />
                    <Route path="/commands" element={<Commands />} />
                    <Route path="/maestro" element={<Maestro />} />
                    <Route path="/settings" element={<Settings />} />
                  </Routes>
                </MainContent>
              </Layout>
            </AuthGuard>
          }
        />
      </Routes>
    </>
  );
}

export default App;
