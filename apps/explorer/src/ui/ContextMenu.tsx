import { useEffect, useState } from 'react';
import { collapse, degreeOf, expand, getCanvas, removeFromCanvas, source } from '../actions';
import type { DegreeSummary } from '../neo4j/source';
import { store } from '../store/store';
import { t } from '../strings';

export interface MenuState {
  id: string | null;
  type: 'node' | 'edge' | 'canvas';
  x: number;
  y: number;
}

export function ContextMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const [deg, setDeg] = useState<DegreeSummary | null>(null);
  const [sub, setSub] = useState<'type' | 'label' | null>(null);
  useEffect(() => {
    if (menu.type === 'node' && menu.id)
      degreeOf(menu.id)
        .then(setDeg)
        .catch(() => {});
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menu, onClose]);

  const act = (fn: () => unknown) => () => {
    onClose();
    fn();
  };
  const id = menu.id!;
  const node = menu.id ? store.nodes.get(menu.id) : undefined;
  const farLabels = node
    ? [
        ...new Set(
          (source.schema?.patterns ?? []).flatMap((p) =>
            node.labels.includes(p.source) ? [p.target] : node.labels.includes(p.target) ? [p.source] : [],
          ),
        ),
      ]
    : [];

  return (
    <div className="menu-backdrop" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())}>
      <ul
        className="menu"
        style={{ left: menu.x, top: menu.y }}
        onClick={(e) => e.stopPropagation()}
        role="menu"
        data-testid="context-menu"
      >
        {menu.type === 'node' && (
          <>
            <li role="menuitem" onClick={act(() => expand(id))}>
              {t.menu.expand}
            </li>
            <li role="menuitem" onClick={() => setSub(sub === 'type' ? null : 'type')}>
              {t.menu.expandType} ▸
            </li>
            {sub === 'type' &&
              (deg?.byType ?? []).map((row) => (
                <li
                  key={row.type}
                  className="sub"
                  role="menuitem"
                  onClick={act(() => expand(id, { types: [row.type] }))}
                >
                  {row.type} <span className="count">{(row.in + row.out).toLocaleString()}</span>
                </li>
              ))}
            {farLabels.length > 0 && (
              <li role="menuitem" onClick={() => setSub(sub === 'label' ? null : 'label')}>
                {t.menu.expandLabel} ▸
              </li>
            )}
            {sub === 'label' &&
              farLabels.map((l) => (
                <li key={l} className="sub" role="menuitem" onClick={act(() => expand(id, { label: l }))}>
                  {l}
                </li>
              ))}
            <li
              role="menuitem"
              onClick={act(() => collapse(id))}
              className={store.collapsible(id).length ? '' : 'disabled'}
            >
              {t.menu.collapse}
            </li>
            <li role="menuitem" onClick={act(() => store.togglePin([id]))}>
              {t.menu.pin}
            </li>
            <li
              role="menuitem"
              onClick={act(() => {
                const ids = [id];
                for (const r of store.rels.values()) {
                  if (r.source === id) ids.push(r.target);
                  if (r.target === id) ids.push(r.source);
                }
                store.select([...new Set(ids)]);
              })}
            >
              {t.menu.select}
            </li>
            <li role="menuitem" onClick={act(() => removeFromCanvas([id]))}>
              {t.menu.remove}
            </li>
          </>
        )}
        {menu.type === 'edge' && (
          <>
            <li role="menuitem" onClick={act(() => store.select([id]))}>
              {t.menu.inspect}
            </li>
            <li role="menuitem" onClick={act(() => removeFromCanvas([id]))}>
              {t.menu.remove}
            </li>
          </>
        )}
        {menu.type === 'canvas' && (
          <>
            <li role="menuitem" onClick={act(() => getCanvas()?.fit())}>
              {t.menu.fit}
            </li>
            <li role="menuitem" onClick={act(() => getCanvas()?.runLayout('force'))}>
              {t.menu.relayout}
            </li>
            <li role="menuitem" onClick={act(() => store.clear())}>
              {t.menu.clear}
            </li>
          </>
        )}
      </ul>
    </div>
  );
}
