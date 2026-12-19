import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const [drawer, setDrawer] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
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
      } else if (e.key === '[') {
        setLeftOpen((v) => !v);
      } else if (e.key === ']') {
        setRightOpen((v) => !v);
      } else if (e.key === '\\') {
        setDrawer((v) => !v);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (store.selection.length) store.remove(store.selection, 'hide');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  // Tell the canvas which parts of the screen the floating panels cover, so fitting
  // and centering use the free area. Measured from the DOM after each layout change.
  const appRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = appRef.current;
    if (!root) return;
    const measure = () => {
      const box = (sel: string) => root.querySelector(sel)?.getBoundingClientRect();
      const W = window.innerWidth,
        H = window.innerHeight;
      const top = box('.top')?.bottom ?? 0;
      const left = box(leftOpen ? '.left' : '.left-handle')?.right ?? 0;
      const right = rightOpen ? W - (box('.right')?.left ?? W) : 0;
      const bottom = H - (box('.drawer')?.top ?? H);
      root.style.setProperty('--inset-left', left + 'px');
      root.style.setProperty('--drawer-left', (leftOpen ? left : 0) + 'px');
      root.style.setProperty('--inset-right', right + 'px');
      root.style.setProperty('--inset-bottom', bottom + 'px');
      getCanvas()?.setInsets([top, right, bottom, left]);
    };
    measure();
    const ro = new ResizeObserver(measure);
    root.querySelectorAll('.top, .left, .right, .drawer').forEach((el) => ro.observe(el));
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  });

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

  const openTab = (k: Tab) => {
    setTab(k);
    setLeftOpen(true);
  };

  return (
    <div className="app" ref={appRef}>
      <main className="center">
        <Canvas />
      </main>
      <header className="top floating">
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
            setLeftOpen(true);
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
      {leftOpen ? (
        <aside className="left floating" data-testid="left-panel">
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
            <span className="spacer" />
            <button
              className="icon"
              onClick={() => setLeftOpen(false)}
              title={t.panels.collapse}
              aria-label={t.panels.collapse}
              data-testid="left-toggle"
            >
              ‹
            </button>
          </nav>
          <div className="panel-body">
            {tab === 'schema' && <SchemaPanel />}
            {tab === 'find' && <FindPanel query={query} onQuery={setQuery} />}
            {tab === 'analyze' && <AnalyzePanel />}
          </div>
        </aside>
      ) : (
        <nav className="left-handle floating" aria-label={t.panels.expand}>
          {(['schema', 'find', 'analyze'] as Tab[]).map((k) => (
            <button key={k} onClick={() => openTab(k)} title={t.rail[k]} data-testid={`tab-${k}`}>
              {t.rail[k]}
            </button>
          ))}
          <button
            className="icon"
            onClick={() => setLeftOpen(true)}
            title={t.panels.expand}
            aria-label={t.panels.expand}
            data-testid="left-toggle"
          >
            ›
          </button>
        </nav>
      )}
      {rightOpen ? (
        <aside className="right floating" data-testid="right-panel">
          <div className="tabs">
            <span className="panel-title">{t.panels.inspector}</span>
            <span className="spacer" />
            <button
              className="icon"
              onClick={() => setRightOpen(false)}
              title={t.panels.collapse}
              aria-label={t.panels.collapse}
              data-testid="right-toggle"
            >
              ›
            </button>
          </div>
          <div className="panel-body">
            <Inspector />
          </div>
        </aside>
      ) : (
        <button
          className="right-handle floating"
          onClick={() => setRightOpen(true)}
          title={t.panels.expand}
          data-testid="right-toggle"
        >
          ‹ {t.panels.inspector}
          {store.selection.length > 0 && <span className="badge">{store.selection.length}</span>}
        </button>
      )}
      <Drawer open={drawer} onToggle={() => setDrawer(!drawer)} />
      {settings && <Settings onClose={() => setSettings(false)} />}
    </div>
  );
}
