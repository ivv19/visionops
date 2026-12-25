import {
  lazy,
  StrictMode,
  Suspense,
  useEffect,
  useSyncExternalStore,
} from 'react';
import { createRoot } from 'react-dom/client';
import { ScanLine, ShieldCheck } from 'lucide-react';
import { BatchPhotoWorkbench } from './pages/BatchPhotoWorkbench';
import './portfolio.css';

const DemoWorkspace = lazy(() => import('./DemoWorkspace'));
const PortfolioMethod = lazy(() =>
  import('./pages/PortfolioMethod').then((module) => ({
    default: module.PortfolioMethod,
  })),
);

function subscribeToHashChange(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function currentRoute() {
  const hash = window.location.hash;
  return hash === '' || hash === '#photo'
    ? 'photo'
    : hash === '#method'
      ? 'method'
      : 'demo';
}

function DemoEntry() {
  const route = useSyncExternalStore(subscribeToHashChange, currentRoute);

  useEffect(() => {
    const label = {
      photo: '照片质检工作台',
      method: '技术说明',
      demo: '进阶巡检样例',
    }[route];
    document.title = `${label} · VisionOps`;
    window.scrollTo({ top: 0 });
  }, [route]);

  return (
    <>
      <div className="vo-app" hidden={route === 'demo'}>
        <header className="vo-header">
          <div className="vo-container vo-header-inner">
            <a className="vo-brand" href="#photo">
              <ScanLine size={28} aria-hidden="true" />
              VisionOps
            </a>
            <nav className="vo-nav" aria-label="主导航">
              <a
                href="#photo"
                aria-current={route === 'photo' ? 'page' : undefined}
              >
                照片质检
              </a>
              <a
                href="#method"
                aria-current={route === 'method' ? 'page' : undefined}
              >
                技术说明
              </a>
            </nav>
            <span className="vo-local">
              <ShieldCheck size={17} aria-hidden="true" />
              本地处理
            </span>
          </div>
        </header>
        <div hidden={route !== 'photo'}>
          <BatchPhotoWorkbench />
        </div>
        {route === 'method' && (
          <div className="vo-container">
            <Suspense
              fallback={
                <p className="vo-loading" role="status">
                  正在打开技术说明…
                </p>
              }
            >
              <PortfolioMethod />
            </Suspense>
          </div>
        )}
      </div>
      {route === 'demo' && (
        <Suspense
          fallback={
            <p className="vo-loading" role="status">
              正在打开进阶巡检…
            </p>
          }
        >
          <DemoWorkspace />
        </Suspense>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DemoEntry />
  </StrictMode>,
);
