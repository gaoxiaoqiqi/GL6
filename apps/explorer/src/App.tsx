import { useEffect, useRef, useState } from 'react';
import { ConnectDialog } from './ui/ConnectDialog';
import { Canvas } from './ui/Canvas';
import { SchemaPanel } from './ui/SchemaPanel';
import { FindPanel } from './ui/FindPanel';
import { AnalyzePanel } from './ui/AnalyzePanel';
import { Inspector } from './ui/Inspector';
import { Drawer } from './ui/Drawer';
import { Settings } from './ui/Settings';
import { useStore } from './ui/useStore';
import {
  disconnect,
  download,
  getCanvas,
  loadView,
  saveView,
  source,
  subgraphCSV,
  subgraphJSON,
  switchDatabase,
} from './actions';
import type { LayoutName } from './canvas/controller';
import { t } from './strings';

type Tab = 'schema' | 'find' | 'analyze';

export function App() {
  const store = useStore();
  const [tab, setTab] = useState<Tab>('schema');
  const [query, setQuery] = useState('');
  const [drawer, setDrawer] = useState(true);
  const [settings, setSettings] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Results arriving in the table open the drawer.
  useEffect(() => {
    if (store.table) setDrawer(true);
  }, [store.table]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (store.selection.length) store.remove(store.selection, 'hide');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  if (!source.schema) return <ConnectDialog />;
  const schema = source.schema;

  const onExport = async (kind: string) => {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    if (kind === 'png') {
      const url = await getCanvas()?.exportPNG();
      if (url) {
        const a = document.createElement('a');
        a.href = url;
        a.download = `explorer-${stamp}.png`;
        a.click();
      }
    } else if (kind === 'json') download(`subgraph-${stamp}.json`, subgraphJSON());
    else if (kind === 'csv') {
      const csv = subgraphCSV();
      download(`nodes-${stamp}.csv`, csv.nodes, 'text/csv');
      download(`relationships-${stamp}.csv`, csv.rels, 'text/csv');
    } else if (kind === 'save') download(`view-${stamp}.json`, JSON.stringify(saveView(), null, 2));
    else if (kind === 'load') fileRef.current?.click();
  };

  return (
    <div className="app">
      <header className="top">
        <span className="brand">
          {t.app.title} <span className="muted">{t.app.poweredBy}</span>
        </span>
        <select
          value={schema.database}
          onChange={(e) => switchDatabase(e.target.value)}
          aria-label="Database"
          data-testid="database"
        >
          {[...new Set([schema.database, ...schema.databases])].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <input
          className="global-search"
          type="search"
          placeholder={t.top.search}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setTab('find');
          }}
          data-testid="global-search"
        />
        <select
          value=""
          onChange={(e) => e.target.value && getCanvas()?.runLayout(e.target.value as LayoutName)}
          aria-label={t.top.layout}
          data-testid="layout"
        >
          <option value="">{t.top.layout}…</option>
          {(Object.keys(t.layouts) as LayoutName[]).map((k) => (
            <option key={k} value={k}>
              {t.layouts[k]}
            </option>
          ))}
        </select>
        <button
          onClick={() => store.undo()}
          disabled={!store.canUndo()}
          title={t.top.undo}
          data-testid="undo"
        >
          ↶
        </button>
        <button
          onClick={() => store.redo()}
          disabled={!store.canRedo()}
          title={t.top.redo}
          data-testid="redo"
        >
          ↷
        </button>
        <button onClick={() => getCanvas()?.fit()} title={t.top.fit}>
          ⤢
        </button>
        <select
          value=""
          onChange={(e) => onExport(e.target.value)}
          aria-label={t.top.export}
          data-testid="export"
        >
          <option value="">{t.top.export}…</option>
          <option value="png">{t.exportMenu.png}</option>
          <option value="json">{t.exportMenu.json}</option>
          <option value="csv">{t.exportMenu.csv}</option>
          <option value="save">{t.exportMenu.saveView}</option>
          <option value="load">{t.exportMenu.loadView}</option>
        </select>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          data-testid="view-file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              await loadView(JSON.parse(await f.text()));
            } catch (err) {
              store.setStatus({ message: (err as Error).message, error: true });
            }
          }}
        />
        <button onClick={() => store.clear()} title={t.top.clear}>
          {t.top.clear}
        </button>
        <button onClick={() => setSettings(true)} title={t.top.settings}>
          ⚙
        </button>
        <button onClick={() => disconnect()}>{t.top.disconnect}</button>
      </header>
      <aside className="left">
        <nav className="tabs">
          {(['schema', 'find', 'analyze'] as Tab[]).map((k) => (
            <button
              key={k}
              className={tab === k ? 'active' : ''}
              onClick={() => setTab(k)}
              data-testid={`tab-${k}`}
            >
              {t.rail[k]}
            </button>
          ))}
        </nav>
        {tab === 'schema' && <SchemaPanel />}
        {tab === 'find' && <FindPanel query={query} onQuery={setQuery} />}
        {tab === 'analyze' && <AnalyzePanel />}
      </aside>
      <main className="center">
        <Canvas />
      </main>
      <aside className="right">
        <Inspector />
      </aside>
      <footer className="bottom">
        <Drawer open={drawer} onToggle={() => setDrawer(!drawer)} />
        <div className={'status' + (store.status.error ? ' error' : '')} role="status" data-testid="status">
          {store.status.busy && <span className="spinner" />}
          {store.status.message}
        </div>
      </footer>
      {settings && <Settings onClose={() => setSettings(false)} />}
    </div>
  );
}
