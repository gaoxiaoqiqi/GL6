import { useEffect, useState } from 'react';
import { collapse, commonNeighbors, degreeOf, expand, findPaths, removeFromCanvas, source } from '../actions';
import type { DegreeSummary } from '../neo4j/source';
import { formatValue, type Plain } from '../neo4j/convert';
import { useStore } from './useStore';
import { t, fmt } from '../strings';

function Props({ props }: { props: Record<string, Plain> }) {
  const entries = Object.entries(props);
  return (
    <table className="props">
      <tbody>
        {entries.map(([k, v]) => (
          <tr key={k}>
            <th>{k}</th>
            <td>{formatValue(v)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NodeInspector({ id }: { id: string }) {
  const store = useStore();
  const n = store.nodes.get(id)!;
  const [deg, setDeg] = useState<DegreeSummary | null>(null);
  useEffect(() => {
    let live = true;
    setDeg(null);
    degreeOf(id)
      .then((d) => live && setDeg(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);
  const shown = store.shownDegree(id);
  const limit = source.limits.expand;
  const hidden = deg ? deg.total - shown : 0;
  const canCollapse = store.collapsible(id).length > 0;
  return (
    <div className="inspector" data-testid="inspector">
      <div className="labels">
        {n.labels.map((l) => (
          <span key={l} className="chip" style={{ background: store.styles[l]?.color }}>
            {l}
          </span>
        ))}
      </div>
      <h2>{store.caption(n)}</h2>
      <div className="buttons">
        <button
          onClick={() => expand(id)}
          disabled={!deg || hidden <= 0 || hidden > limit}
          data-testid="expand-all"
        >
          {t.inspector.expandAll}
        </button>
        <button onClick={() => collapse(id)} disabled={!canCollapse}>
          {t.inspector.collapse}
        </button>
        <button onClick={() => store.togglePin([id])}>
          {store.pinned.has(id) ? t.inspector.unpin : t.inspector.pin}
        </button>
        <button onClick={() => removeFromCanvas([id])}>{t.inspector.hide}</button>
      </div>
      <h3>{t.inspector.relationships}</h3>
      {!deg && <p className="muted">{t.inspector.loading}</p>}
      {deg && (
        <>
          <p className="muted" data-testid="degree-total">
            {fmt(t.inspector.total, { n: deg.total.toLocaleString(), shown })}
          </p>
          {hidden > limit && <p className="warn">{fmt(t.inspector.supernode, { limit })}</p>}
          <table className="degrees">
            <tbody>
              {deg.byType.map((row) => (
                <tr key={row.type}>
                  <th>{row.type}</th>
                  <td>
                    {row.out > 0 && (
                      <button
                        className="small"
                        onClick={() => expand(id, { direction: 'out', types: [row.type] })}
                        title={t.inspector.loadMore}
                      >
                        → {row.out.toLocaleString()}
                      </button>
                    )}
                  </td>
                  <td>
                    {row.in > 0 && (
                      <button
                        className="small"
                        onClick={() => expand(id, { direction: 'in', types: [row.type] })}
                        title={t.inspector.loadMore}
                      >
                        ← {row.in.toLocaleString()}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3>{t.inspector.properties}</h3>
      <Props props={n.props} />
      <p className="muted small-text">elementId {n.eid}</p>
    </div>
  );
}

function RelInspector({ id }: { id: string }) {
  const store = useStore();
  const r = store.rels.get(id)!;
  const a = store.nodes.get(r.source);
  const b = store.nodes.get(r.target);
  return (
    <div className="inspector" data-testid="inspector">
      <div className="labels">
        <span className="chip type">{r.type}</span>
      </div>
      <p>
        <button className="link" onClick={() => store.select([r.source])}>
          {a ? store.caption(a) : r.source}
        </button>{' '}
        →{' '}
        <button className="link" onClick={() => store.select([r.target])}>
          {b ? store.caption(b) : r.target}
        </button>
      </p>
      <h3>{t.inspector.properties}</h3>
      <Props props={r.props} />
      <div className="buttons">
        <button onClick={() => removeFromCanvas([id])}>{t.inspector.hide}</button>
      </div>
      <p className="muted small-text">elementId {r.eid}</p>
    </div>
  );
}

export function Inspector() {
  const store = useStore();
  const sel = store.selection;
  if (!sel.length) return <p className="muted inspector-empty">{t.inspector.empty}</p>;
  if (sel.length === 1)
    return store.nodes.has(sel[0]) ? <NodeInspector id={sel[0]} /> : <RelInspector id={sel[0]} />;
  const nodes = sel.filter((id) => store.nodes.has(id));
  return (
    <div className="inspector" data-testid="inspector">
      <h2>{fmt(t.inspector.selected, { n: sel.length })}</h2>
      <ul className="selection-list">
        {nodes.map((id) => (
          <li key={id}>{store.caption(store.nodes.get(id)!)}</li>
        ))}
      </ul>
      <div className="buttons">
        {nodes.length === 2 && (
          <button onClick={() => findPaths(nodes[0], nodes[1])}>{t.inspector.findPaths}</button>
        )}
        {nodes.length >= 2 && <button onClick={() => commonNeighbors(nodes)}>{t.inspector.common}</button>}
        <button onClick={() => store.togglePin(nodes)}>{t.inspector.pin}</button>
        <button onClick={() => removeFromCanvas(sel)}>{t.inspector.hide}</button>
      </div>
    </div>
  );
}
