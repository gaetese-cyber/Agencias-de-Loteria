const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.resolve(__dirname, '../caja.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
    // Enable foreign keys
    db.run('PRAGMA foreign_keys = ON;', (pragmaErr) => {
      if (pragmaErr) console.error('Error enabling foreign keys:', pragmaErr);
    });
  }
});

// Helper functions to wrap db calls in Promises
const dbRun = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
};

const dbAll = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

const dbGet = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

// Check if a column exists on a table
const columnExists = async (table, column) => {
  const info = await dbAll(`PRAGMA table_info(${table})`);
  return info.some(col => col.name === column);
};

// Default expense categories seeded for every new agency
const DEFAULT_CATEGORIES = [
  'Pago Mayorista',
  'Luz',
  'Impuestos / Tasas',
  'Librería / Papelería',
  'Limpieza',
  'Adelantos de Sueldo',
  'Retiros Personales',
  'Alquiler'
];

// Seed the default expense categories for a given agency
const seedDefaultCategories = async (agenciaId) => {
  for (const cat of DEFAULT_CATEGORIES) {
    await dbRun(
      'INSERT OR IGNORE INTO cuentas_gasto (agencia_id, nombre) VALUES (?, ?)',
      [agenciaId, cat]
    );
  }
};

const initDb = async () => {
  // ============================================================
  // 0. AGENCIAS (tenants) + super-admin
  // ============================================================
  await dbRun(`
    CREATE TABLE IF NOT EXISTS agencias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      es_admin INTEGER DEFAULT 0,
      activo INTEGER DEFAULT 1,
      pagado_hasta TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Seed super-admin (the app owner) if none exists
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@loterias.app').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin1234';
  const existingAdmin = await dbGet('SELECT id FROM agencias WHERE es_admin = 1 LIMIT 1');
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(adminPassword, 10);
    await dbRun(
      "INSERT INTO agencias (nombre, email, password_hash, es_admin, activo, pagado_hasta) VALUES (?, ?, ?, 1, 1, '2099-12-31')",
      ['Administrador', adminEmail, hash]
    );
    console.log(`Super-admin creado: ${adminEmail} (contraseña por defecto: "${adminPassword}" — cambiala)`);
  }

  // ============================================================
  // 1. caja_diaria  (legacy migration: ensure nombre + agencia_id, drop UNIQUE)
  // ============================================================
  const cajaInfo = await dbGet("SELECT sql FROM sqlite_master WHERE type='table' AND name='caja_diaria'");
  if (cajaInfo) {
    const sql = cajaInfo.sql.toLowerCase();
    const needsRebuild = sql.includes('unique') || !sql.includes('nombre') || !sql.includes('agencia_id');
    if (needsRebuild) {
      console.log('Migrando caja_diaria (multi-agencia)...');
      await dbRun(`
        CREATE TABLE IF NOT EXISTS caja_diaria_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          agencia_id INTEGER,
          fecha TEXT NOT NULL,
          nombre TEXT NOT NULL DEFAULT 'Caja 1',
          saldo_inicial REAL DEFAULT 0,
          efectivo_real REAL DEFAULT 0,
          cerrado INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      const hasNombre = sql.includes('nombre');
      const hasAgencia = sql.includes('agencia_id');
      const nombreSel = hasNombre ? 'nombre' : "'Caja 1'";
      const agenciaSel = hasAgencia ? 'agencia_id' : 'NULL';
      await dbRun(`
        INSERT INTO caja_diaria_new (id, agencia_id, fecha, nombre, saldo_inicial, efectivo_real, cerrado, created_at)
        SELECT id, ${agenciaSel}, fecha, ${nombreSel}, saldo_inicial, efectivo_real, cerrado, created_at FROM caja_diaria
      `);
      await dbRun('PRAGMA foreign_keys = OFF;');
      await dbRun('DROP TABLE caja_diaria;');
      await dbRun('ALTER TABLE caja_diaria_new RENAME TO caja_diaria;');
      await dbRun('PRAGMA foreign_keys = ON;');
      console.log('Migración de caja_diaria completada.');
    }
  }

  await dbRun(`
    CREATE TABLE IF NOT EXISTS caja_diaria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agencia_id INTEGER,
      fecha TEXT NOT NULL,
      nombre TEXT NOT NULL DEFAULT 'Caja 1',
      saldo_inicial REAL DEFAULT 0,
      efectivo_real REAL DEFAULT 0,
      cerrado INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS ventas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caja_id INTEGER NOT NULL,
      juego TEXT NOT NULL,
      importe REAL DEFAULT 0,
      FOREIGN KEY (caja_id) REFERENCES caja_diaria (id) ON DELETE CASCADE
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS transferencias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caja_id INTEGER NOT NULL,
      concepto TEXT NOT NULL,
      importe REAL DEFAULT 0,
      FOREIGN KEY (caja_id) REFERENCES caja_diaria (id) ON DELETE CASCADE
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS gastos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caja_id INTEGER NOT NULL,
      descripcion TEXT NOT NULL,
      importe REAL DEFAULT 0,
      medio_pago TEXT DEFAULT 'EFECTIVO',
      FOREIGN KEY (caja_id) REFERENCES caja_diaria (id) ON DELETE CASCADE
    )
  `);

  // Migration: add medio_pago column to gastos if it doesn't exist
  if (!(await columnExists('gastos', 'medio_pago'))) {
    await dbRun("ALTER TABLE gastos ADD COLUMN medio_pago TEXT DEFAULT 'EFECTIVO'");
    console.log('Migration: added medio_pago to gastos table');
  }

  await dbRun(`
    CREATE TABLE IF NOT EXISTS movimientos_auxiliares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caja_id INTEGER NOT NULL,
      tipo TEXT NOT NULL, -- 'COBRO', 'DEUDA', 'REGALO', 'PREMIO'
      nombre_apellido TEXT,
      importe REAL DEFAULT 0,
      metodo_pago TEXT DEFAULT 'EFECTIVO', -- 'EFECTIVO', 'TRANSFERENCIA'
      FOREIGN KEY (caja_id) REFERENCES caja_diaria (id) ON DELETE CASCADE
    )
  `);

  // ============================================================
  // 2. cuentas_gasto  (legacy migration: add agencia_id, UNIQUE(agencia_id, nombre))
  // ============================================================
  const cuentasInfo = await dbGet("SELECT sql FROM sqlite_master WHERE type='table' AND name='cuentas_gasto'");
  if (cuentasInfo && !cuentasInfo.sql.toLowerCase().includes('agencia_id')) {
    console.log('Migrando cuentas_gasto (multi-agencia)...');
    await dbRun(`
      CREATE TABLE cuentas_gasto_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agencia_id INTEGER,
        nombre TEXT NOT NULL,
        UNIQUE (agencia_id, nombre)
      )
    `);
    await dbRun('INSERT INTO cuentas_gasto_new (id, agencia_id, nombre) SELECT id, NULL, nombre FROM cuentas_gasto');
    await dbRun('PRAGMA foreign_keys = OFF;');
    await dbRun('DROP TABLE cuentas_gasto;');
    await dbRun('ALTER TABLE cuentas_gasto_new RENAME TO cuentas_gasto;');
    await dbRun('PRAGMA foreign_keys = ON;');
    console.log('Migración de cuentas_gasto completada.');
  }
  await dbRun(`
    CREATE TABLE IF NOT EXISTS cuentas_gasto (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agencia_id INTEGER,
      nombre TEXT NOT NULL,
      UNIQUE (agencia_id, nombre)
    )
  `);

  // ============================================================
  // 3. deudores  (legacy migration: add agencia_id, UNIQUE(agencia_id, nombre))
  // ============================================================
  const deudoresInfo = await dbGet("SELECT sql FROM sqlite_master WHERE type='table' AND name='deudores'");
  if (deudoresInfo && !deudoresInfo.sql.toLowerCase().includes('agencia_id')) {
    console.log('Migrando deudores (multi-agencia)...');
    await dbRun(`
      CREATE TABLE deudores_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agencia_id INTEGER,
        nombre TEXT NOT NULL,
        UNIQUE (agencia_id, nombre)
      )
    `);
    await dbRun('INSERT INTO deudores_new (id, agencia_id, nombre) SELECT id, NULL, nombre FROM deudores');
    await dbRun('PRAGMA foreign_keys = OFF;');
    await dbRun('DROP TABLE deudores;');
    await dbRun('ALTER TABLE deudores_new RENAME TO deudores;');
    await dbRun('PRAGMA foreign_keys = ON;');
    console.log('Migración de deudores completada.');
  }
  await dbRun(`
    CREATE TABLE IF NOT EXISTS deudores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agencia_id INTEGER,
      nombre TEXT NOT NULL,
      UNIQUE (agencia_id, nombre)
    )
  `);

  // ============================================================
  // 4. Adopt legacy data (no agencia_id) into a default agency
  // ============================================================
  const legacyCount = await dbGet('SELECT COUNT(*) as c FROM caja_diaria WHERE agencia_id IS NULL');
  const legacyCuentas = await dbGet('SELECT COUNT(*) as c FROM cuentas_gasto WHERE agencia_id IS NULL');
  const legacyDeudores = await dbGet('SELECT COUNT(*) as c FROM deudores WHERE agencia_id IS NULL');
  const hasLegacy = (legacyCount.c + legacyCuentas.c + legacyDeudores.c) > 0;

  if (hasLegacy) {
    const defEmail = (process.env.AGENCIA_EMAIL || 'agencia@loterias.app').toLowerCase();
    let defAgency = await dbGet('SELECT id FROM agencias WHERE email = ?', [defEmail]);
    if (!defAgency) {
      const defPassword = process.env.AGENCIA_PASSWORD || 'agencia1234';
      const hash = bcrypt.hashSync(defPassword, 10);
      const r = await dbRun(
        "INSERT INTO agencias (nombre, email, password_hash, es_admin, activo, pagado_hasta) VALUES (?, ?, ?, 0, 1, '2099-12-31')",
        ['Mi Agencia', defEmail, hash]
      );
      defAgency = { id: r.lastID };
      console.log(`Datos existentes adoptados por la agencia "Mi Agencia": ${defEmail} (contraseña por defecto: "${defPassword}")`);
    }
    await dbRun('UPDATE caja_diaria SET agencia_id = ? WHERE agencia_id IS NULL', [defAgency.id]);
    await dbRun('UPDATE cuentas_gasto SET agencia_id = ? WHERE agencia_id IS NULL', [defAgency.id]);
    await dbRun('UPDATE deudores SET agencia_id = ? WHERE agencia_id IS NULL', [defAgency.id]);
  }

  console.log('Database tables initialized successfully');
};

module.exports = {
  db,
  dbRun,
  dbAll,
  dbGet,
  initDb,
  seedDefaultCategories,
  columnExists
};
