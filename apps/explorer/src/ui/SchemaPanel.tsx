import { useEffect, useState } from 'react';
import { loadSample, loadWholeGraph, MAX_CANVAS_NODES, source } from '../actions';
import { useStore } from './useStore';
import { guessCaption } from '../store/store';
import { fmt, t } from '../strings';

function CaptionPicker({ label }: { label: string }) {
  const store = useStore();
  const [keys, setKeys] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    source
      .propertiesOf(label)
      .then((p) => live && setKeys(p.map((x) => x.name)))
      .catch(() => live && setKeys([]));
    return () => {
      live = false;
    };
  }, [label]);
  const style = store.styles[label];
  const current = style?.caption || (keys ? guessCaption({}, keys) : '');
  return (
    <select
      aria-label={`${t.rail.caption} ${label}`}
      value={current}
      onChange={(e) => store.setStyle(label, { caption: e.target.value })}
    >
      {!keys && <option value={current}>{current || '…'}</option>}
      {keys?.map((k) => (
        <option key={k} value={k}>
          {k}
        </option>
      ))}
    </select>
  );
}

export function SchemaPanel() {
  const store = useStore();
  const schema = source.schema!;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="panel schema-panel">
      <div className="panel-row">
        <h3>{t.rail.labels}</h3>
        <button
          className="small"
          onClick={() => loadWholeGraph()}
          title={fmt(t.rail.wholeTitle, { cap: MAX_CANVAS_NODES.toLocaleString() })}
          data-testid="whole-graph"
        >
          {t.rail.whole}
        </button>
      </div>
      <ul className="schema-list">
        {schema.labels.map((l) => (
          <li key={l}>
            <div className="schema-row">
              <input
                type="checkbox"
                title={t.rail.show}
                checked={!store.hiddenLabels.has(l)}
                onChange={() => store.toggleLabel(l)}
              />
              <input
                type="color"
                title={t.rail.color}
                value={store.styles[l]?.color ?? '#a5abb6'}
                onChange={(e) => store.setStyle(l, { color: e.target.value })}
              />
              <button className="link" onClick={() => setOpen(open === l ? null : l)} title={t.rail.caption}>
                {l}
              </button>
              <span className="count">{(schema.labelCounts[l] ?? 0).toLocaleString()}</span>
              <button
                className="small"
                onClick={() => loadSample(l)}
                title={t.rail.sample}
                data-testid={`sample-${l}`}
              >
                +{source.limits.sample}
              </button>
            </div>
            {open === l && (
              <div className="schema-detail">
                {t.rail.caption}: <CaptionPicker label={l} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <h3>{t.rail.types}</h3>
      <ul className="schema-list">
        {schema.types.map((ty) => (
          <li key={ty}>
            <div className="schema-row">
              <input
                type="checkbox"
                title={t.rail.show}
                checked={!store.hiddenTypes.has(ty)}
                onChange={() => store.toggleType(ty)}
              />
              <span className="type-name">{ty}</span>
              <span className="count">{(schema.typeCounts[ty] ?? 0).toLocaleString()}</span>
            </div>
          </li>
        ))}
      </ul>
      <h3>{t.rail.server}</h3>
      <p className="muted">
        Neo4j {schema.server.version} {schema.server.edition}
        <br />
        {t.rail.gds}: {schema.server.gds ? t.rail.present : t.rail.absent}
        <br />
        {t.rail.apoc}: {schema.server.apoc ? t.rail.present : t.rail.absent}
      </p>
    </div>
  );
}
