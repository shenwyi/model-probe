import { DatabaseSync } from "node:sqlite";

const databasePath = process.argv[2];

if (!databasePath) {
  console.error("Usage: node scripts/inspect-cc-switch-schema.mjs <database-path>");
  process.exit(1);
}

const database = new DatabaseSync(databasePath, { readOnly: true });
const tables = database
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
  .all();

for (const { name } of tables) {
  const columns = database
    .prepare(`PRAGMA table_info(${JSON.stringify(name)})`)
    .all()
    .map((column) => `${column.name}:${column.type}`);

  console.log(`${name} => ${columns.join(", ")}`);
}

database.close();
