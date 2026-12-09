const fs = require('node:fs/promises');
const path = require('node:path');
require('dotenv').config();
const db = require('../src/db');

async function migrate() {
  const directory = path.resolve(__dirname, '../db/migrations');
  const files = (await fs.readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = await fs.readFile(path.join(directory, file), 'utf8');
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('COMMIT');
      console.log(`Applied ${file}`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      // Migrations are designed to run once; PostgreSQL reports existing objects on rerun.
      if (error.code !== '42P07' && error.code !== '42710' && error.code !== '42P06') throw error;
      console.log(`Skipped already-applied objects in ${file}; verify schema before continuing.`);
    } finally {
      client.release();
    }
  }
  await db.end();
}

migrate().catch(async (error) => {
  console.error('Migration failed:', error);
  await db.end();
  process.exitCode = 1;
});
