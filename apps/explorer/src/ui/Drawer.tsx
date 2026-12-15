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

export function Drawer({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const [tab, setTab] = useState<'results' | 'cypher'>('results');
  return (
    <section className={'drawer' + (open ? ' open' : '')}>
      <div className="tabs">
        <button
          className={tab === 'results' ? 'active' : ''}
          onClick={() => (setTab('results'), !open && onToggle())}
        >
          {t.table.results}
        </button>
        <button
          className={tab === 'cypher' ? 'active' : ''}
          onClick={() => (setTab('cypher'), !open && onToggle())}
          data-testid="cypher-tab"
        >
          {t.table.cypher}
        </button>
        <span className="spacer" />
        <button className="small" onClick={onToggle} aria-label="Toggle drawer">
          {open ? '▾' : '▴'}
        </button>
      </div>
      {open && (tab === 'results' ? <ResultsTable /> : <CypherConsole onRan={() => setTab('results')} />)}
    </section>
  );
}
