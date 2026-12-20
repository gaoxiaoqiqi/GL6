import { useState } from 'react';
import { addToCanvas, runCypher } from '../actions';
import { useStore } from './useStore';
import { t } from '../strings';

function ResultsTable() {
  const store = useStore();
  const table = store.table;
  if (!table) return <p className="muted pad">{t.table.empty}</p>;
  const selected = new Set(store.selection);
  return (
    <div className="results" data-testid="results">
      <div className="results-head">
        <strong>{table.title}</strong>
        {table.scope && <span className="scope">{table.scope}</span>}
        {table.note && <span className="muted">{table.note}</span>}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr
                key={i}
                className={row.ids.some((id) => selected.has(id)) ? 'selected' : ''}
                onClick={async () => {
                  if (row.add) await addToCanvas(row.add);
                  const nodes = row.ids.filter((id) => store.nodes.has(id));
                  store.select(row.ids.filter((id) => store.nodes.has(id) || store.rels.has(id)));
                  if (nodes.length) store.focus(nodes);
                }}
              >
                {row.cells.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CypherConsole({ onRan }: { onRan: () => void }) {
  const [query, setQuery] = useState('');
  const [add, setAdd] = useState(true);
  const run = async () => {
    if (!query.trim()) return;
    if (await runCypher(query, add)) onRan();
  };
  return (
    <div className="cypher">
      <textarea
        value={query}
        placeholder={t.cypher.placeholder}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run();
        }}
        spellCheck={false}
        data-testid="cypher-input"
      />
      <div className="cypher-actions">
        <button className="primary" onClick={run} data-testid="cypher-run">
          {t.cypher.run}
        </button>
        <label>
          <input type="checkbox" checked={add} onChange={(e) => setAdd(e.target.checked)} />{' '}
          {t.cypher.addResults}
        </label>
        <span className="muted small-text">{t.cypher.hint}</span>
      </div>
    </div>
  );
}

/** Floating results drawer. Collapsed, it is a slim bar with the tabs and the status line. */
export function Drawer({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const store = useStore();
  const [tab, setTab] = useState<'results' | 'cypher'>('results');
  const show = (next: 'results' | 'cypher') => {
    setTab(next);
    if (!open) onToggle();
  };
  return (
    <section className={'drawer floating' + (open ? ' open' : '')} data-testid="drawer">
      <div className="tabs">
        <button
          className={open && tab === 'results' ? 'active' : ''}
          onClick={() => show('results')}
          data-testid="results-tab"
        >
          {t.table.results}
        </button>
        <button
          className={open && tab === 'cypher' ? 'active' : ''}
          onClick={() => show('cypher')}
          data-testid="cypher-tab"
        >
          {t.table.cypher}
        </button>
        <div className={'status' + (store.status.error ? ' error' : '')} role="status" data-testid="status">
          {store.status.busy && <span className="spinner" />}
          {store.status.message}
        </div>
        <button
          className="icon"
          onClick={onToggle}
          aria-label={open ? t.panels.collapse : t.panels.expand}
          title={open ? t.panels.collapse : t.panels.expand}
          data-testid="drawer-toggle"
        >
          {open ? '▾' : '▴'}
        </button>
      </div>
      <div className="drawer-body" hidden={!open || tab !== 'results'}>
        <ResultsTable />
      </div>
      <div className="drawer-body" hidden={!open || tab !== 'cypher'}>
        <CypherConsole onRan={() => setTab('results')} />
      </div>
    </section>
  );
}
