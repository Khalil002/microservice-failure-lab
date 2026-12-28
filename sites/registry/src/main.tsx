import { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import logo from './assets/logo.png';
import { LAB_URL } from './links.ts';
import { CreatePage, DeletePage, FindPage, Home, LogPage, ModifyPage } from './pages.tsx';
import './registry.css';

const PAGES = [
  { path: '/create', label: 'Create Person', Page: CreatePage },
  { path: '/modify', label: 'Modify Person', Page: ModifyPage },
  { path: '/find', label: 'Find Person', Page: FindPage },
  { path: '/delete', label: 'Delete Person', Page: DeletePage },
  { path: '/log', label: 'Log', Page: LogPage },
];

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function Registry() {
  const path = useSyncExternalStore(subscribe, () => location.hash.slice(1));
  const current = PAGES.find((p) => p.path === path);
  return (
    <>
      <nav>
        <a className="logo" href="#/"><img src={logo} alt="DataHub home" /></a>
        {PAGES.map((p) => (
          <a key={p.path} href={`#${p.path}`} aria-current={p === current ? 'page' : undefined}>{p.label}</a>
        ))}
        <a className="lab-link" href={LAB_URL} target="lab">Open the lab</a>
      </nav>
      <main className={current ? 'page' : 'home'}>{current ? <current.Page /> : <Home />}</main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Registry /></StrictMode>);
