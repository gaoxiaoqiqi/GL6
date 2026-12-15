// Load the end-to-end fixture into a Neo4j database. Refuses to touch a database
// that already holds data unless --force is given.
//   NEO4J_URI=bolt://localhost:7687 NEO4J_USER=neo4j NEO4J_PASSWORD=... npm run seed
import neo4j from 'neo4j-driver';
import { readFile } from 'node:fs/promises';

const uri = process.env.NEO4J_URI ?? 'bolt://127.0.0.1:7687';
const auth = neo4j.auth.basic(process.env.NEO4J_USER ?? 'neo4j', process.env.NEO4J_PASSWORD ?? 'neo4j');
const database = process.env.NEO4J_DATABASE || undefined;
const force = process.argv.includes('--force');

const driver = neo4j.driver(uri, auth);
const session = driver.session({ database });
try {
  const count = (await session.run('MATCH (n) RETURN count(n) AS c')).records[0].get('c').toNumber();
  if (count > 0 && !force) {
    console.error(
      `The database already has ${count} nodes. Use an empty database, or pass --force to add the fixture anyway.`,
    );
    process.exitCode = 1;
  } else {
    const text = await readFile(new URL('../tests/fixtures/sample.cypher', import.meta.url), 'utf8');
    const statements = text
      .split(/;\s*\n/)
      .map((s) => s.replace(/^\s*\/\/.*$/gm, '').trim())
      .filter(Boolean);
    for (const s of statements) await session.run(s);
    console.log(`Loaded ${statements.length} statements into ${uri}.`);
  }
} finally {
  await session.close();
  await driver.close();
}
