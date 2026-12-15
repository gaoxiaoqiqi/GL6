import { useEffect, useRef, useState } from 'react';
import { addNode, loadMatches, search, source } from '../actions';
import type { SearchHit } from '../neo4j/source';
import { formatValue } from '../neo4j/convert';
import { store } from '../store/store';
import { t } from '../strings';

/** Search grouped by label, with optional label and property filters. */
export function FindPanel({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const schema = source.schema!;
  const [label, setLabel] = useState<string>('');
  const [property, setProperty] = useState<string>('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number>(0);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (!query.trim()) {
      setHits(null);
      return;
    }
    setBusy(true);
    timer.current = window.setTimeout(async () => {
      const res = await search(query, { label: label || null, property: property || null });
      if (res === null) return; // superseded by a newer search
      setHits(res);
      setBusy(false);
    }, 250);
    return () => window.clearTimeout(timer.current);
  }, [query, label, property]);

  const groups = new Map<string, SearchHit[]>();
  for (const h of hits ?? []) {
    const l = store.primaryLabel(h.node);
    if (!groups.has(l)) groups.set(l, []);
    groups.get(l)!.push(h);
  }

  return (
    <div className="panel find-panel">
      <input
        className="search"
        type="search"
        placeholder={t.top.search}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits?.[0]) addNode(hits[0].node);
        }}
        data-testid="find-input"
      />
      <div className="row">
        <select value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Label filter">
          <option value="">{t.rail.anyLabel}</option>
          {schema.labels.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <select value={property} onChange={(e) => setProperty(e.target.value)} aria-label="Property filter">
          <option value="">{t.rail.anyProperty}</option>
          {schema.propertyKeys.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {label && (
        <button className="wide" onClick={() => loadMatches(query, { label, property: property || null })}>
          {t.rail.loadAll}
        </button>
      )}
      <p className="muted small-text">{t.rail.resultsHint}</p>
      {busy && <p className="muted">{t.rail.searching}</p>}
      {!busy && hits && !hits.length && <p className="muted">{t.rail.noResults}</p>}
      {[...groups].map(([l, list]) => (
        <div key={l} className="hit-group">
          <h4>
            <span className="swatch" style={{ background: store.styles[l]?.color }} /> {l}
          </h4>
          <ul className="hits" data-testid="search-hits">
            {list.map((h) => (
              <li key={h.node.id}>
                <button
                  className={'hit' + (store.nodes.has(h.node.id) ? ' on-canvas' : '')}
                  onClick={(e) => addNode(h.node, { focus: !e.shiftKey })}
                >
                  <span className="caption">{store.caption(h.node)}</span>
                  {h.matched && h.matched !== store.styleOf(h.node).caption && (
                    <span className="matched">
                      {h.matched}: {formatValue(h.node.props[h.matched]).slice(0, 60)}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
