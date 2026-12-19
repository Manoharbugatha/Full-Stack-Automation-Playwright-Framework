require('dotenv').config();
const mysql = require('mysql2/promise');

const target = process.argv[2] || 'TABLES';

(async () => {
  let conn;
  try {
    conn = await mysql.createConnection({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      family: 4,
      connectTimeout: 20000,
    });

    if (target.toUpperCase() === 'TABLES') {
      const [rows] = await conn.execute('SHOW TABLES');
      console.log(`\nTables in database "${process.env.DB_NAME}":`);
      console.table(rows);
    } else {
      const [cols] = await conn.execute(`DESCRIBE \`${target.replace(/`/g, '')}\``);
      console.log(`\nSchema for table "${target}":`);
      console.table(cols.map((r) => ({ Field: r.Field, Type: r.Type, Null: r.Null, Key: r.Key })));
    }
  } catch (err) {
    console.error(`\nDB Connection/Query Error: ${err.message}`);
  } finally {
    if (conn) await conn.end();
  }
})();
