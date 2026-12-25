import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, errorMessage, post, request, setCsrfToken } from './api';
import { useApi } from './hooks';
import type { Incident, Job, List, Session, Site } from './types';
import { Layout, pageLabels } from './components/Layout';
import type { Page } from './components/Layout';
import { ErrorBanner, Loading } from './components/ui';
import { DemoTaskDialog } from './features/DemoTaskDialog';
import { resetDemo } from './demoBackend';
import { publicAsset } from './features/publicAsset';
import { Workbench } from './pages/Workbench';
import { Incidents } from './pages/Incidents';
import { Jobs } from './pages/Jobs';
import { Assets } from './pages/Assets';
import { Models } from './pages/Models';
import { Knowledge } from './pages/Knowledge';
import { Settings } from './pages/Settings';
import { Login } from './pages/Login';
import { SceneRules } from './pages/SceneRules';
import { focusSection } from './features/ReviewGuide';
export const parsePage = (): Page => {
  const p = window.location.hash.slice(1);
  return Object.prototype.hasOwnProperty.call(pageLabels, p) ? (p as Page) : 'workbench';
};
export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [demoEpoch, setDemoEpoch] = useState(0);
  const client = useQueryClient();
  function acceptSession(value: Session) {
    setCsrfToken(value.csrfToken);
    setSession(value);
    setError('');
  }
  useEffect(() => {
    const expire = () => {
      setCsrfToken('');
      setSession(null);
      setError('会话已过期，请重新登录。');
      client.clear();
    };
    window.addEventListener('visionops:session-expired', expire);
    return () => window.removeEventListener('visionops:session-expired', expire);
  }, [client]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    async function bootstrap() {
      try {
        let value: Session;
        try {
          value = await request<Session>('/auth/me', { signal: controller.signal });
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 401) throw e;
          if (!active) return;
          value = await post<Session>('/auth/demo');
        }
        if (active) acceptSession(value);
      } catch (e) {
        if (active)
          setError(
            e instanceof ApiError && [401, 403, 404].includes(e.status) ? '' : errorMessage(e),
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);
  function reset() {
    resetDemo();
    client.clear();
    window.location.hash = 'workbench';
    setDemoEpoch((current) => current + 1);
  }
  if (loading)
    return (
      <div className="boot-screen">
        <img src={publicAsset('favicon.svg')} alt="" />
        <strong>VisionOps</strong>
        <Loading label="正在连接工作空间…" />
      </div>
    );
  if (!session)
    return (
      <Login onLogin={acceptSession} initialError={error} retry={() => setAttempt((n) => n + 1)} />
    );
  return <Workspace key={demoEpoch} session={session} reset={reset} error={error} />;
}
function Workspace({
  session,
  reset,
  error,
}: {
  session: Session;
  reset: () => void;
  error: string;
}) {
  const [page, setPage] = useState<Page>(parsePage);
  const [siteId, setSiteId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [replay, setReplay] = useState<{ siteId: string; source?: Incident } | null>(null);
  const [highlight, setHighlight] = useState('');
  const [selectionError, setSelectionError] = useState('');
  const [focusEvidence, setFocusEvidence] = useState(false);
  const openRequest = useRef(0);
  const sites = useApi<List<Site>>('/sites');
  const client = useQueryClient();
  useEffect(() => {
    const listener = () => {
      openRequest.current++;
      setPage(parsePage());
    };
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, []);
  useEffect(() => {
    document.title = `${pageLabels[page]} · VisionOps 公开演示`;
  }, [page]);
  function navigate(p: Page) {
    openRequest.current++;
    setSelectionError('');
    window.location.hash = p;
    setPage(p);
  }
  async function selectIncident(id: string) {
    const currentRequest = ++openRequest.current;
    setSelectionError('');
    const path = `/incidents/${encodeURIComponent(id)}`;
    try {
      const incident = await client.fetchQuery({
        queryKey: [path],
        queryFn: ({ signal }) => request<Incident>(path, { signal }),
      });
      if (currentRequest !== openRequest.current) return;
      setSiteId(incident.siteId);
      setSelectedId(incident.id);
      setFocusEvidence(true);
      navigate('workbench');
    } catch (failure) {
      if (currentRequest === openRequest.current) setSelectionError(errorMessage(failure));
    }
  }
  useEffect(() => {
    if (page === 'workbench' && focusEvidence) {
      const frame = requestAnimationFrame(() => {
        focusSection('review-evidence');
        setFocusEvidence(false);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [page, focusEvidence]);
  function changeSite(id: string) {
    setSiteId(id);
    setSelectedId('');
  }
  function onCreated(job: Job) {
    setReplay(null);
    setHighlight(job.id);
    navigate('jobs');
  }
  const newTask = (source?: Incident) => setReplay({ siteId: source?.siteId ?? siteId, source });
  return (
    <Layout page={page} navigate={navigate} session={session} reset={reset}>
      {(error || selectionError) && <ErrorBanner message={error || selectionError} />}
      {sites.isError && (
        <ErrorBanner message={errorMessage(sites.error)} retry={() => void sites.refetch()} />
      )}{' '}
      {page === 'workbench' && (
        <Workbench
          siteId={siteId}
          setSiteId={changeSite}
          sites={sites.data?.items ?? []}
          selectedId={selectedId}
          select={setSelectedId}
          newTask={newTask}
          allEvents={() => navigate('incidents')}
          canReview={['admin', 'operator'].includes(session.user.role)}
        />
      )}{' '}
      {page === 'incidents' && (
        <Incidents
          sites={sites.data?.items ?? []}
          siteId={siteId}
          setSiteId={changeSite}
          select={(id) => void selectIncident(id)}
        />
      )}{' '}
      {page === 'jobs' && (
        <Jobs
          key={highlight}
          newTask={() => newTask()}
          openIncident={(id) => void selectIncident(id)}
          highlight={highlight}
        />
      )}{' '}
      {page === 'assets' && <Assets newTask={() => newTask()} />} {page === 'models' && <Models />}{' '}
      {page === 'knowledge' && <Knowledge canEdit={session.user.role === 'admin'} />}{' '}
      {page === 'rules' && (
        <SceneRules
          sites={sites.data?.items ?? []}
          siteId={siteId}
          setSiteId={changeSite}
          canWrite={false}
        />
      )}
      {page === 'settings' && <Settings session={session} />}{' '}
      {replay && (
        <DemoTaskDialog
          source={replay.source}
          siteId={replay.siteId}
          siteName={sites.data?.items.find((site) => site.id === replay.siteId)?.name}
          onClose={() => setReplay(null)}
          onCreated={onCreated}
        />
      )}
    </Layout>
  );
}
