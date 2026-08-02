import { DatabaseSync } from "node:sqlite";

const databasePath = process.argv[2];

if (!databasePath) {
  console.error("Usage: node scripts/inspect-cc-switch-providers.mjs <database-path>");
  process.exit(1);
}

const describe = (value, prefix = "") => {
  if (!value || typeof value !== "object") return [];

  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object" && !Array.isArray(child)) {
      return [path, ...describe(child, path)];
    }
    return [`${path}:${Array.isArray(child) ? "array" : typeof child}`];
  });
};

const database = new DatabaseSync(databasePath, { readOnly: true });
const providers = database
  .prepare(
    "SELECT app_type, name, settings_config, is_current FROM providers ORDER BY app_type, sort_index",
  )
  .all();

for (const provider of providers) {
  let settings = {};
  try {
    settings = JSON.parse(provider.settings_config || "{}");
  } catch {
    settings = { invalid_json: true };
  }

  console.log(
    JSON.stringify({
      appType: provider.app_type,
      name: provider.name,
      current: Boolean(provider.is_current),
      fields: describe(settings),
    }),
  );
}

database.close();
