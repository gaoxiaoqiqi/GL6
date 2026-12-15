// Case authors use normal JavaScript functions so snippets have full syntax and type tooling.
// Their bodies become editable, off-line programs. Build-time constants become ordinary locals.
const definitions = new Map();

export function example(id, hint, fn, options = {}) {
  if (definitions.has(id)) throw new Error('Duplicate case ' + id);
  const { params = {}, helpers = [], libraries = [], note = '', files = [], delay = 0 } = options;
  const preface = Object.entries(params).map(
    ([name, value]) => 'const ' + name + ' = ' + JSON.stringify(value) + ';',
  );
  const raw = fn.toString();
  const body = raw.slice(raw.indexOf('{') + 1, raw.lastIndexOf('}')).trim();
  definitions.set(id, {
    id,
    hint,
    note,
    libraries,
    files,
    delay,
    source: [...preface, body, ...helpers.map((f) => f.toString())].join('\n\n'),
  });
}

export function readExamples(manifest) {
  const refs = manifest.sections.flatMap((s) =>
    s.groups.flatMap((g) => g.items.map((t) => [s.key, g.key, t.slug].join('/'))),
  );
  const missing = refs.filter((k) => !definitions.has(k)),
    extra = [...definitions.keys()].filter((k) => !refs.includes(k));
  if (missing.length || extra.length)
    throw Error('Missing ' + missing.join(', ') + '; unknown ' + extra.join(', '));
  return refs.map((id) => definitions.get(id));
}
