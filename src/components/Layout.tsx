import {
  Activity,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Box,
  House,
  Image,
  RotateCcw,
  Menu,
  Settings,
  ClipboardList,
  ScanLine,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session } from '../types';
import { focusSection } from '../features/ReviewGuide';
import { publicAsset } from '../features/publicAsset';
export type Page =
  'workbench' | 'incidents' | 'jobs' | 'assets' | 'models' | 'knowledge' | 'rules' | 'settings';
const nav = [
  { id: 'workbench', label: '巡检工作台', icon: House },
  { id: 'incidents', label: '事件中心', icon: Bell },
  { id: 'jobs', label: '任务中心', icon: ClipboardList },
  { id: 'assets', label: '数据与实验', icon: Activity },
  { id: 'models', label: '模型管理', icon: Box },
  { id: 'rules', label: '场景规则', icon: ScanLine },
  { id: 'knowledge', label: '知识库', icon: BookOpen },
  { id: 'settings', label: '设置', icon: Settings },
] as const;
const mainNavigation = nav.slice(0, 3);
const capabilityNavigation = nav.slice(3);
export const pageLabels: Record<Page, string> = {
  workbench: '巡检工作台',
  incidents: '事件中心',
  jobs: '任务中心',
  assets: '数据与实验',
  models: '模型管理',
  knowledge: '知识库',
  rules: '场景规则',
  settings: '设置',
};
export function Layout({
  page,
  navigate,
  session,
  reset,
  children,
}: {
  page: Page;
  navigate: (p: Page) => void;
  session: Session;
  reset: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [showCapabilities, setShowCapabilities] = useState(() => capabilityNavigation.some(({ id }) => id === page));
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  function closeMenu() {
    setOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const mobile = window.matchMedia('(max-width: 760px)');
    const resize = () => { if (!mobile.matches) setOpen(false); };
    mobile.addEventListener('change', resize);
    return () => mobile.removeEventListener('change', resize);
  }, [open]);
  function go(p: Page) {
    navigate(p);
    setOpen(false);
    requestAnimationFrame(() => focusSection('main-content'));
  }
  function renderNavItem({ id, label, icon: Icon }: (typeof nav)[number]) {
    return (
      <a
        key={id}
        href={`#${id}`}
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
          event.preventDefault();
          go(id);
        }}
        className={`nav-item ${page === id ? 'active' : ''}`}
        aria-current={page === id ? 'page' : undefined}
      >
        <Icon size={18} aria-hidden="true" />
        {label}
      </a>
    );
  }
  return (
    <div className="app-shell">
      <aside
        id="workspace-navigation"
        className={`sidebar ${open ? 'sidebar-open' : ''}`}
        aria-label="主导航"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) closeMenu();
        }}
      >
        <div className="brand">
          <img src={publicAsset('favicon.svg')} alt="" />
          <span>VisionOps</span>
          <button
            className="icon-button mobile-close"
            ref={closeButton}
            onClick={closeMenu}
            aria-label="关闭导航"
          >
            <X size={20} />
          </button>
        </div>
        <nav aria-label="工作空间">
          <a className="nav-item" href="#photo">
            <Image size={18} aria-hidden="true" />
            照片质检
          </a>
          {mainNavigation.map(renderNavItem)}
          <details
            className="capability-navigation"
            open={showCapabilities}
            onToggle={(event) => setShowCapabilities(event.currentTarget.open)}
          >
            <summary>
              项目能力 <ChevronDown size={16} aria-hidden="true" />
            </summary>
            {capabilityNavigation.map(renderNavItem)}
          </details>
        </nav>
        <div className="sidebar-bottom">
          <span className="workspace-user">{session.user.name}</span>
          <button className="nav-item reset-demo" onClick={reset}>
            <RotateCcw size={17} aria-hidden="true" /> 重置演示
          </button>
        </div>
      </aside>
      {open && (
        <div className="sidebar-scrim" aria-hidden="true" onClick={closeMenu} />
      )}
      <div className="main-shell" inert={open}>
        <header className="topbar">
          <button
            className="icon-button menu-button"
            ref={menuButton}
            aria-label="打开导航"
            aria-controls="workspace-navigation"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Menu size={20} />
          </button>
          <span className="topbar-brand">VisionOps</span>
          <ChevronRight size={13} aria-hidden="true" />
          <strong>{pageLabels[page]}</strong>
          <div className="topbar-right">
            <span className="demo-label">公开演示</span>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {page !== 'workbench' && <div className="public-demo-note">
            <strong>合成样例</strong>
            <span>图像对比、复核、任务和问答均在当前浏览器演示。任务回放使用预置结果。</span>
          </div>}
          {children}
        </main>
      </div>
    </div>
  );
}
