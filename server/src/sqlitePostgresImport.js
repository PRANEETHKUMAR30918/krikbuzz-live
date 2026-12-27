import crypto from 'node:crypto';

export const SQLITE_EXPORT_TABLES = [
  'users',
  'matches',
  'tournaments',
  'fixtures',
  'balls',
  'ball_corrections',
  'predictions',
  'chat_messages',
  'innings_summaries',
  'fan_polls',
  'fan_poll_votes',
  'match_snapshots',
  'push_subscriptions',
  'fantasy_teams',
];

function quoteIdentifier(identifier) {
  if (typeof identifier !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(identifier)) {
    throw new Error(`Unsafe SQL identifier in SQLite export: ${String(identifier)}`);
  }
  return `"${identifier}"`;
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'string') return `'${value.replace(/'/g, "''")}'`;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  throw new Error('SQLite export contains a non-scalar or non-finite column value.');
}

export function verifySqliteExport(document) {
  if (!document || document.format !== 'krikbuzz-sqlite-export' || document.version !== 1) {
    throw new Error('Unsupported SQLite export format or version.');
  }
  if (typeof document.checksum !== 'string' || !/^[a-f0-9]{64}$/.test(document.checksum)) {
    throw new Error('SQLite export checksum is missing or malformed.');
  }
  const { checksum, ...payload } = document;
  const actual = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  if (actual !== checksum) throw new Error('SQLite export checksum mismatch; refusing to import.');
  if (!document.tables || !document.counts) throw new Error('SQLite export is missing tables or row counts.');
  for (const table of SQLITE_EXPORT_TABLES) {
    if (!Array.isArray(document.tables[table])) throw new Error(`SQLite export is missing table data: ${table}`);
    if (document.counts[table] !== document.tables[table].length) {
      throw new Error(`SQLite export row count mismatch for table: ${table}`);
    }
  }
  return true;
}

export function buildSqliteImportSql(document) {
  verifySqliteExport(document);
  const tableChecks = SQLITE_EXPORT_TABLES.map((table) =>
    `EXISTS (SELECT 1 FROM ${quoteIdentifier(table)} LIMIT 1)`
  ).join(' OR ');
  const statements = [
    'BEGIN;',
    `DO $krikbuzz$ BEGIN IF ${tableChecks} THEN RAISE EXCEPTION 'PostgreSQL import target must be empty'; END IF; END $krikbuzz$;`,
  ];

  for (const table of SQLITE_EXPORT_TABLES) {
    const rows = document.tables[table];
    if (!rows.length) continue;
    const columns = Object.keys(rows[0]);
    if (!columns.length) throw new Error(`SQLite export has rows without columns: ${table}`);
    const expectedColumns = columns.join('\u0000');
    for (const row of rows) {
      if (Object.keys(row).join('\u0000') !== expectedColumns) {
        throw new Error(`Inconsistent column order or shape in SQLite export table: ${table}`);
      }
    }
    const columnSql = columns.map(quoteIdentifier).join(', ');
    for (const row of rows) {
      const valuesSql = columns.map((column) => sqlLiteral(row[column])).join(', ');
      statements.push(`INSERT INTO ${quoteIdentifier(table)} (${columnSql}) VALUES (${valuesSql});`);
    }
  }

  for (const table of SQLITE_EXPORT_TABLES) {
    const expected = document.counts[table];
    statements.push(
      `DO $krikbuzz$ BEGIN IF (SELECT COUNT(*) FROM ${quoteIdentifier(table)}) <> ${expected} THEN RAISE EXCEPTION 'Imported row count mismatch for table ${table}'; END IF; END $krikbuzz$;`
    );
  }
  statements.push('COMMIT;');
  return statements.join('\n') + '\n';
}
