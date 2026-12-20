# Neo4j Explorer on GL6

A browser app that connects to any Neo4j 5.x database, reads its schema, and lets you find entities, grow the picture one hop at a time and analyze relationships. GL6 draws and lays out the graph. Neo4j stays the source of truth.

![The explorer with a betweenness ranking on the sample graph](./screenshot.png)

**Try it online:** <https://gaoxiaoqiqi.github.io/GL6/explorer/#demo> opens on the built-in company network, no database needed. The same page connects to your own Neo4j over `neo4j+s://` or to one on `localhost`.

The canvas holds a working subgraph, never the database. Every action either pulls a bounded slice of Neo4j into that subgraph or analyzes the slice already there.

## Run it

GL6 is consumed from this repository (`"@gaoxiaoqiqi/gl6": "file:../.."`), so build it first.

```sh
# at the repository root
npm ci && npm run build

# in apps/explorer
npm install
npm run dev          # http://localhost:5173
```

You need a Neo4j 5.x database reachable from your browser. For a local one:

```sh
docker run --rm -p 7474:7474 -p 7687:7687 -e NEO4J_AUTH=neo4j/explorer-demo neo4j:5
```

Open the app and connect to `neo4j://localhost:7687` (or `bolt://`) with that user and password. `?uri=...&user=...&database=...` in the address pre-fills the dialog. The password is never part of the address and is never stored.

No database at hand? The connect dialog offers two in-memory samples, and everything works on them except the Cypher console:

- **Company network** (`#demo` or `#demo-companies`): about 3,000 nodes and 11,000 relationships over 9 labels and 14 relationship types. It has companies, funds, investors, founders, products, cities, countries and industries. Two mega-funds with about 630 links each are there to try the supernode guard. Funding rounds give parallel relationships between the same pair, and some nodes carry two labels.
- **Small film graph** (`#demo-films`): the same graph the tests seed into Neo4j.

The database menu in the top bar switches between them. `VITE_PREVIEW=1 npm run build` makes a build that opens straight on the company network, for hosting where the page cannot open network connections. The GitHub Pages copy is an ordinary build, linked with `#demo`, so it can still connect to a real database.

To load the small sample graph used by the tests into an empty database:

```sh
NEO4J_URI=bolt://localhost:7687 NEO4J_USER=neo4j NEO4J_PASSWORD=explorer-demo npm run seed
```

`npm run build` writes a static site to `dist/` that can be served from any web server. A page served over HTTPS can only open an encrypted connection (`neo4j+s://`, `bolt+s://`) unless the database is on localhost; the connect dialog says so before the driver fails.

## What it does

| Job | How |
| --- | --- |
| Connect | URI, user, password, database. Recent addresses are remembered, passwords are not. Labels, relationship types, counts, label-to-label patterns, indexes, server version and the presence of GDS and APOC are read at connect time. |
| Start | An empty canvas shows the schema as a graph: one circle per label sized by count. Clicking one loads a sample of 25 nodes with up to 6 neighbors each, so the sample shows how the label connects. The Schema tab does the same with a `+25` button per label. "Show the whole graph" (or "Whole graph" in the Schema tab) loads every node and relationship when the database has at most 10,000 nodes, and the first 50,000 relationships. |
| Explore | Search across properties, grouped by label, with optional label and property filters. Uses a full-text index when the database has one. Enter adds the first hit; shift-click adds without moving the view. "Load all matches" loads a filtered label up to the row limit. |
| Expand | Double-click a node, or use the inspector and the right-click menu: expand all, by type and direction, or to a label. New neighbors fan out around the node and existing nodes stay put. After each add, relationships to nodes already on the canvas are loaded too, so triangles appear without another step. |
| Supernodes | A node with more hidden neighbors than the limit (100) is never expanded by a double-click. A badge shows the hidden count and the inspector lists counts per type and direction, each loading the next 100. |
| Collapse | Removes the neighbors an expand brought in, unless they are pinned or still linked to something else. Every add, expand, collapse and removal is one undo step (Ctrl+Z, Ctrl+Shift+Z). |
| Analyze | Shortest paths and common neighbors run in Neo4j over the whole database. Degree, PageRank, betweenness, closeness, Louvain, label propagation and connected components run in a Web Worker over the nodes on the canvas. Scores size the nodes, groups color them, and every result states its scope, such as "PageRank over the 170 nodes on canvas". |
| Cypher | A read-only console. Each query runs `EXPLAIN` first and anything that is not a read is refused before it runs; the read transaction is a second guard at the server. Nodes and relationships in the result can be added to the canvas. |
| Style | Color, caption property and visibility per label, visibility per relationship type, legend with click-to-hide. |
| Keep and share | Save a view (element ids, positions, pins, style rules, filters) as JSON and reopen it on another machine; it re-fetches the ids. Export a PNG of the whole canvas, or the subgraph as JSON or CSV. |

Every query is parameterized and runs in a read transaction with a 5 s timeout and a row limit. Labels and relationship types, which Cypher cannot take as parameters, are checked against the discovered schema and backtick-escaped. Limits are adjustable under ⚙.

The canvas fills the whole window. The left rail (Schema, Find, Analyze), the inspector on the right and the results drawer at the bottom float over it, and each one collapses with its own button or with `[`, `]` and `\`. Fitting and centering use the part of the canvas no open panel covers.

Without WebGL2 the app falls back to a table of the working subgraph.

## Code

| Path | Role |
| --- | --- |
| `src/neo4j/cypher.ts` | Every query template. The only place Cypher text is built. |
| `src/neo4j/source.ts` | Driver, sessions, timeouts, cancellation, schema discovery. The only code that talks to Neo4j. |
| `src/neo4j/convert.ts` | Driver values to plain JSON at the boundary; `n:`/`r:` prefixed element ids. |
| `src/store/store.ts` | The working subgraph, selection, style rules, expand provenance and undo history. |
| `src/canvas/controller.ts` | Diffs the store into GL6 batch writes; style mapping functions; layouts; events. |
| `src/canvas/expandLayout.ts` | Places new neighbors around the expanded node and relaxes only them. |
| `src/analysis/` | On-canvas algorithms and their worker. PageRank, communities and components come from `@gaoxiaoqiqi/gl6/analysis`. |
| `src/actions.ts` | User intents: read from the source, write one change to the store. |
| `src/ui/` | React panels. All strings are in `src/strings.ts`. |

## Tests

```sh
npm test                 # unit tests: query templates, value mapping, store, algorithms, expand layout
npm run test:e2e         # Playwright against a live Neo4j loaded with `npm run seed`
npm run bench            # canvas timing with synthetic data, no database needed
```

`test:e2e` reads `NEO4J_URI`, `NEO4J_USER` and `NEO4J_PASSWORD`, starts Vite and drives Chromium through 13 flows: connect and schema, search, expand, double-click expand, collapse and undo, closing triangles, paths, common neighbors, analysis scope, the read-only console, supernode slices, saved views and exports. Set `CHROMIUM_PATH` to use a specific Chromium.

## Canvas timing

`npm run bench` adds synthetic subgraphs through the explorer's own store and GL6 binding (half nodes, half relationships). Measured in headless Chromium with SwiftShader, which renders WebGL on the CPU, in a 4-core container; a real GPU will be faster. Times are in milliseconds.

| Elements on canvas | Initial add | Expand by 100 | Remove 100 | Force layout |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 418 | 64 | 17 | 961 |
| 10,000 | 724 | 157 | 183 | 12,698 |
| 50,000 | 6,653 | 728 | 729 | not run |

An expand at 10,000 elements takes about 160 ms of data writes and drawing, above the design's 50 ms goal. GL6 rebuilds its model index and visible scene on every add or remove, so the cost grows with what is already on the canvas. That confirms the first "Gaps in GL6" item: GL6 needs an append path for incremental adds. Full force layouts on large canvases run in GL6's layout worker and do not block the page.

## Decisions

The design ended with six open questions. Until they are answered, this build follows its recommendations:

- React with Vite, inside `apps/explorer`.
- The browser connects straight to Neo4j; no proxy.
- Read-only.
- Neo4j 5.x and later (`elementId()`, `COUNT {}` subqueries, `SHOW` commands).
- Up to 10,000 nodes on the canvas.
- English first, with every string in one file.

## Not in this build

Whole-database rankings and communities through Graph Data Science, a pattern sketcher, the timebar, hull outlines for communities, and a thin proxy for shared deployments. The query layer is isolated in `src/neo4j`, so a proxy or another openCypher engine can implement the same source interface.
