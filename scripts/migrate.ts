import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(/^\s*DATABASE_URL\s*=\s*(.+?)\s*$/);
      if (match) {
        return match[1].replace(/^['"]|['"]$/g, "");
      }
    }
  }
  throw new Error("DATABASE_URL is not set in environment or .env.local/.env");
}

async function main() {
  const databaseUrl = loadDatabaseUrl();
  const sql = neon(databaseUrl);
  const schemaPath = path.resolve(process.cwd(), "db/schema.sql");
  const rawSql = fs.readFileSync(schemaPath, "utf8");

  // Strip full-line comments and split on semicolons
  const cleaned = rawSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  const statements = cleaned
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    await sql.query(stmt);
  }

  const tables = (await sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('demo_cases', 'decision_events')
    ORDER BY table_name
  `) as Array<{ table_name: string }>;

  console.log(
    `Applied ${statements.length} DDL statements. Verified tables: ${tables.map((t) => t.table_name).join(", ")}`,
  );
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
