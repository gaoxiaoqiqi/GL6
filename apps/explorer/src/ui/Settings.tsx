import { useState } from 'react';
import { source } from '../actions';
import type { Limits } from '../neo4j/source';
import { t } from '../strings';

export function Settings({ onClose }: { onClose: () => void }) {
  const [limits, setLimits] = useState<Limits>({ ...source.limits });
  const field = (key: keyof Limits, label: string, min: number, max: number) => (
    <label key={key}>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={limits[key]}
        onChange={(e) =>
          setLimits({ ...limits, [key]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })
        }
      />
    </label>
  );
  return (
    <div className="connect-backdrop" onClick={onClose}>
      <form
        className="connect settings"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          source.limits = limits;
          onClose();
        }}
      >
        <h1>{t.settings.title}</h1>
        {field('search', t.settings.search, 1, 1000)}
        {field('expand', t.settings.expand, 1, 5000)}
        {field('rows', t.settings.rows, 10, 100000)}
        {field('timeoutMs', t.settings.timeout, 500, 600000)}
        {field('sample', t.settings.sample, 1, 1000)}
        {field('pathHops', t.settings.pathHops, 1, 15)}
        <button type="submit" className="primary">
          {t.settings.done}
        </button>
      </form>
    </div>
  );
}
