import { useEffect, useMemo, useState } from 'react';
import { connect, connectDemo, recentConnections } from '../actions';
import { checkMixedContent } from '../neo4j/source';
import { SAMPLES } from '../neo4j/samples';
import { t, fmt } from '../strings';

/** A hosted preview build (VITE_PREVIEW=1) cannot reach a database, so it opens on the sample graph. */
const PREVIEW = import.meta.env.VITE_PREVIEW === '1';
let autoStarted = false;

export function ConnectDialog() {
  const params = new URLSearchParams(location.search);
  const recent = useMemo(recentConnections, []);
  const [uri, setUri] = useState(params.get('uri') ?? recent[0]?.uri ?? 'neo4j://localhost:7687');
  const [user, setUser] = useState(params.get('user') ?? recent[0]?.user ?? 'neo4j');
  const [password, setPassword] = useState('');
  const [database, setDatabase] = useState(params.get('database') ?? recent[0]?.database ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mixed = checkMixedContent(uri);

  async function demo(sample?: string) {
    setBusy(true);
    setError('');
    try {
      await connectDemo(sample);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  // #demo (or #demo-films) in the address opens a sample graph straight away, as a hosted preview does.
  useEffect(() => {
    // Only on page load: the dialog also mounts for a moment while switching samples.
    if (autoStarted) return;
    autoStarted = true;
    const named = SAMPLES.find((x) => location.hash === '#demo-' + x.name || params.get('demo') === x.name);
    if (named) demo(named.name);
    else if (PREVIEW || location.hash === '#demo' || params.has('demo')) demo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await connect({ uri: uri.trim(), user, password, database: database.trim() || undefined });
    } catch (err) {
      setError(fmt(t.connect.failed, { error: (err as Error).message }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="connect-backdrop">
      <form className="connect" onSubmit={submit} aria-label={t.connect.title}>
        <h1>{t.connect.title}</h1>
        <label>
          {t.connect.uri}
          <input
            name="uri"
            value={uri}
            onChange={(e) => setUri(e.target.value)}
            list="recent-uris"
            autoComplete="off"
            required
          />
          <datalist id="recent-uris">
            {recent.map((r) => (
              <option key={r.uri + r.user} value={r.uri} />
            ))}
          </datalist>
        </label>
        <div className="row">
          <label>
            {t.connect.user}
            <input
              name="user"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              autoComplete="username"
            />
          </label>
          <label>
            {t.connect.password}
            <input
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
        </div>
        <label>
          {t.connect.database}
          <input
            name="database"
            value={database}
            placeholder={t.connect.databaseHint}
            onChange={(e) => setDatabase(e.target.value)}
          />
        </label>
        {PREVIEW && <p className="warn">{t.demo.previewNote}</p>}
        {mixed && <p className="warn">{t.connect.mixedContent}</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy || !!mixed}>
          {busy ? t.connect.connecting : t.connect.submit}
        </button>
        <p className="note">{t.connect.note}</p>
        <div className="demo-box">
          <span>{t.demo.or}</span>
          {SAMPLES.map((x) => (
            <div key={x.name} className="sample">
              <button
                type="button"
                onClick={() => demo(x.name)}
                disabled={busy}
                data-testid={'demo-' + x.name}
              >
                {x.title}
              </button>
              <span className="note">{x.summary}</span>
            </div>
          ))}
          <p className="note">{t.demo.note}</p>
        </div>
      </form>
    </div>
  );
}
