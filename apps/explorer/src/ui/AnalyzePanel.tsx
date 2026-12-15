import { useState } from 'react';
import { clearAnalysis, commonNeighbors, findPaths, runAnalysis, source } from '../actions';
import { useStore } from './useStore';
import { t } from '../strings';
import type { Algorithm } from '../analysis/algorithms';

export function AnalyzePanel() {
  const store = useStore();
  const [hops, setHops] = useState(source.limits.pathHops);
  const [directed, setDirected] = useState(false);
  const selectedNodes = store.selection.filter((id) => store.nodes.has(id));
  const algo = (a: Algorithm, label: string) => (
    <button key={a} onClick={() => runAnalysis(a)} data-testid={`algo-${a}`}>
      {label}
    </button>
  );
  return (
    <div className="panel analyze-panel">
      <h3>{t.analysis.connect}</h3>
      <div className="row">
        <label>
          {t.analysis.maxHops}{' '}
          <input
            type="number"
            min={1}
            max={15}
            value={hops}
            onChange={(e) => setHops(Number(e.target.value))}
            style={{ width: 48 }}
          />
        </label>
        <label>
          <input type="checkbox" checked={directed} onChange={(e) => setDirected(e.target.checked)} />{' '}
          {t.analysis.directed}
        </label>
      </div>
      <div className="buttons">
        <button
          disabled={selectedNodes.length !== 2}
          title={selectedNodes.length !== 2 ? t.analysis.needTwo : ''}
          onClick={() => findPaths(selectedNodes[0], selectedNodes[1], { maxHops: hops, directed })}
          data-testid="find-paths"
        >
          {t.analysis.paths}
        </button>
        <button
          disabled={selectedNodes.length < 2}
          title={selectedNodes.length < 2 ? t.analysis.needSeveral : ''}
          onClick={() => commonNeighbors(selectedNodes)}
          data-testid="common-neighbors"
        >
          {t.analysis.common}
        </button>
      </div>
      <h3>{t.analysis.rank}</h3>
      <div className="buttons">
        {algo('degree', t.analysis.degree)}
        {algo('pagerank', t.analysis.pagerank)}
        {algo('betweenness', t.analysis.betweenness)}
        {algo('closeness', t.analysis.closeness)}
      </div>
      <h3>{t.analysis.groups}</h3>
      <div className="buttons">
        {algo('louvain', t.analysis.louvain)}
        {algo('labelPropagation', t.analysis.labelPropagation)}
        {algo('components', t.analysis.components)}
      </div>
      {store.analysis && (
        <button className="wide" onClick={clearAnalysis}>
          {t.analysis.clear}
        </button>
      )}
      {source.schema?.server.gds && <p className="muted small-text">{t.analysis.gdsNote}</p>}
    </div>
  );
}
