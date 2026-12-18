import { schema } from './catalog.js';

export const databaseTools = ['list_tables', 'describe_schema', 'read_rows'].map((name) => ({
  name,
  readOnly: true,
  description: name.replaceAll('_', ' '),
  inputSchema: schema(name === 'list_tables' ? {} : { table: 'string' }),
}));

// Only the operator can provision connection strings. Each alias has explicit tenant ownership.
export function databaseSecret(alias, userId) {
  const entries = JSON.parse(process.env.MAKECHAT_DATABASES || '{}');
  const entry = Object.hasOwn(entries, alias) && entries[alias];
  if (!entry || entry.owner !== String(userId) || !['postgres', 'mysql', 'mongo'].includes(entry.driver)) {
    throw new Error('Database profile unavailable');
  }
  return { driver: entry.driver, uri: entry.uri };
}

export function tableName(table) {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(table) || typeof table !== 'string')
    throw new Error('Invalid table');
  return table;
}
export async function readDatabase(secret, name, args) {
  const list = name === 'list_tables',
    describe = name === 'describe_schema';
  const table = list ? null : tableName(args.table);
  if (secret.driver === 'mongo') {
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(secret.uri, {
      serverSelectionTimeoutMS: 5000,
      timeoutMS: 5000,
      maxPoolSize: 1,
    });
    try {
      const db = client.db();
      if (list) return (await db.listCollections({}, { nameOnly: true }).toArray()).slice(0, 100);
      const rows = await db
        .collection(table)
        .find({}, { maxTimeMS: 5000 })
        .limit(describe ? 1 : 100)
        .toArray();
      return describe ? Object.keys(rows[0] || {}) : rows;
    } finally {
      await client.close();
    }
  }
  if (secret.driver === 'postgres') {
    const { Client } = await import('pg');
    const client = new Client({
      connectionString: secret.uri,
      connectionTimeoutMillis: 5000,
      query_timeout: 5000,
    });
    try {
      await client.connect();
      await client.query('BEGIN READ ONLY');
      await client.query("SET LOCAL statement_timeout = '5s'");
      if (list)
        return (
          await client.query(
            "SELECT table_name FROM information_schema.tables WHERE table_schema='public' LIMIT 100",
          )
        ).rows;
      if (describe)
        return (
          await client.query(
            "SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 LIMIT 100",
            [table],
          )
        ).rows;
      return (await client.query(`SELECT * FROM public."${table}" LIMIT 100`)).rows;
    } finally {
      await client.end();
    }
  }
  const mysql = await import('mysql2/promise');
  const client = await mysql.createConnection({
    uri: secret.uri,
    connectTimeout: 5000,
    multipleStatements: false,
  });
  try {
    await client.query('START TRANSACTION READ ONLY');
    const sql = list
      ? 'SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() LIMIT 100'
      : describe
        ? 'SELECT column_name,data_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? LIMIT 100'
        : 'SELECT * FROM ?? LIMIT 100';
    return (await client.query({ sql, timeout: 5000 }, list ? [] : [table]))[0];
  } finally {
    client.destroy();
  }
}
