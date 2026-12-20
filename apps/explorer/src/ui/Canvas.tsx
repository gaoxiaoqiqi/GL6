import { useEffect, useRef, useState } from 'react';
import { CanvasController, webgl2Available } from '../canvas/controller';
import { attachCanvas, expand, loadWholeGraph, source } from '../actions';
import { useStore } from './useStore';
import { SchemaGraph } from './SchemaGraph';
import { ContextMenu, type MenuState } from './ContextMenu';
import { t } from '../strings';

/** Without WebGL2 the explorer falls back to a table of the working subgraph. */
function TableOnly() {
  const store = useStore();
  return (
    <div className="table-only">
      <p className="warn">{t.noWebgl}</p>
      <table>
        <tbody>
          {[...store.nodes.values()].map((n) => (
            <tr
              key={n.id}
              className={store.selection.includes(n.id) ? 'selected' : ''}
              onClick={() => store.select([n.id])}
              onDoubleClick={() => expand(n.id)}
            >
              <td>{n.labels.join(', ')}</td>
              <td>{store.caption(n)}</td>
              <td>+{store.hiddenNeighbors(n.id)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Canvas() {
  const store = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [gl] = useState(webgl2Available);

  useEffect(() => {
    if (!gl || !ref.current) return;
    const c = new CanvasController(
      ref.current,
      store,
      {
        onExpand: (id) => expand(id),
        onContextMenu: (id, type, x, y) => setMenu({ id, type, x, y }),
      },
      mapRef.current ?? undefined,
    );
    attachCanvas(c);
    (window as unknown as { __explorer: unknown }).__explorer = { canvas: c, store };
    return () => {
      attachCanvas(null);
      c.destroy();
    };
  }, [gl, store]);

  if (!gl) return <TableOnly />;
  const empty = store.nodes.size === 0;
  return (
    <div className="canvas-wrap">
      <div className="canvas" ref={ref} data-testid="canvas" />
      <div className="minimap-slot" ref={mapRef} hidden={empty} />
      {empty && source.schema && (
        <div className="empty-state">
          <div className="empty-text">
            <h2>{t.empty.title}</h2>
            <p>{t.empty.body}</p>
            <button
              className="primary whole"
              onClick={() => loadWholeGraph()}
              data-testid="whole-graph-empty"
            >
              {t.empty.whole}
            </button>
          </div>
          <SchemaGraph schema={source.schema} />
        </div>
      )}
      {store.analysis && (
        <div className="scope-banner" data-testid="scope-banner">
          <strong>{store.analysis.title}</strong> · {store.analysis.scope}
        </div>
      )}
      <div className="legend">
        {[...new Set([...store.nodes.values()].map((n) => store.primaryLabel(n)))].slice(0, 12).map((l) => (
          <button
            key={l}
            className={store.hiddenLabels.has(l) ? 'off' : ''}
            onClick={() => store.toggleLabel(l)}
          >
            <span className="swatch" style={{ background: store.styles[l]?.color }} />
            {l}
          </button>
        ))}
      </div>
      <div className="counts muted small-text" data-testid="counts">
        {store.nodes.size.toLocaleString()} nodes · {store.rels.size.toLocaleString()} relationships
      </div>
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
