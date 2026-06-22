const path = require('path');
const fs = require('fs');

// We use a separate test database file
const testDbPath = path.resolve(__dirname, '../test_caja.db');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

// Override DB connection by temporarily modifying index or creating a local test db
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database(testDbPath);

const dbRun = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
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

const initSchema = async () => {
  await dbRun('PRAGMA foreign_keys = ON;');
  
  await dbRun(`
    CREATE TABLE IF NOT EXISTS caja_diaria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      FOREIGN KEY (caja_id) REFERENCES caja_diaria (id) ON DELETE CASCADE
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS movimientos_auxiliares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caja_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      nombre_apellido TEXT,
      importe REAL DEFAULT 0,
      FOREIGN KEY (caja_id) REFERENCES caja_diaria (id) ON DELETE CASCADE
    )
  `);
};

const runTests = async () => {
  try {
    console.log('Starting automated tests...');
    await initSchema();
    console.log('Test schema initialized.');

    // 1. Insert daily sheet
    const resSheet = await dbRun(
      'INSERT INTO caja_diaria (fecha, saldo_inicial, efectivo_real, cerrado) VALUES (?, ?, ?, 0)',
      ['2026-06-18', 10000.0, 11200.0]
    );
    const cajaId = resSheet.lastID;

    // 2. Insert sales (total = 4000)
    await dbRun('INSERT INTO ventas (caja_id, juego, importe) VALUES (?, ?, ?)', [cajaId, 'Quiniela Matutina', 1500.0]);
    await dbRun('INSERT INTO ventas (caja_id, juego, importe) VALUES (?, ?, ?)', [cajaId, 'Quiniela Vespertina', 2500.0]);

    // 3. Insert cobros (total = 2000)
    await dbRun('INSERT INTO movimientos_auxiliares (caja_id, tipo, nombre_apellido, importe) VALUES (?, ?, ?, ?)', [cajaId, 'COBRO', 'Juan Perez', 2000.0]);

    // 4. Insert gastos (total = 500)
    await dbRun('INSERT INTO gastos (caja_id, descripcion, importe) VALUES (?, ?, ?)', [cajaId, 'Luz', 500.0]);

    // 5. Insert regalos (total = 100)
    await dbRun('INSERT INTO movimientos_auxiliares (caja_id, tipo, nombre_apellido, importe) VALUES (?, ?, ?, ?)', [cajaId, 'REGALO', 'Galo', 100.0]);

    // 6. Insert premios (total = 3000)
    await dbRun('INSERT INTO movimientos_auxiliares (caja_id, tipo, nombre_apellido, importe) VALUES (?, ?, ?, ?)', [cajaId, 'PREMIO', null, 3000.0]);

    // 7. Insert deudas/fiados (total = 400)
    await dbRun('INSERT INTO movimientos_auxiliares (caja_id, tipo, nombre_apellido, importe) VALUES (?, ?, ?, ?)', [cajaId, 'DEUDA', 'Maria', 400.0]);

    // 8. Insert transferencias (total = 800)
    await dbRun('INSERT INTO transferencias (caja_id, concepto, importe) VALUES (?, ?, ?)', [cajaId, 'Transf Banco', 800.0]);

    // 9. Execute aggregate query
    const query = `
      SELECT 
        c.id, 
        c.fecha, 
        c.saldo_inicial, 
        c.efectivo_real, 
        c.cerrado,
        (SELECT COALESCE(SUM(importe), 0) FROM ventas WHERE caja_id = c.id) as total_ventas,
        (SELECT COALESCE(SUM(importe), 0) FROM transferencias WHERE caja_id = c.id) as total_transferencias,
        (SELECT COALESCE(SUM(importe), 0) FROM gastos WHERE caja_id = c.id) as total_gastos,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'COBRO') as total_cobros,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'DEUDA') as total_deudas,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'REGALO') as total_regalos,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'PREMIO') as total_premios
      FROM caja_diaria c
      WHERE c.id = ?
    `;

    const row = await dbGet(query, [cajaId]);

    // Perform verification assertions
    const totalIngresos = row.total_ventas + row.total_cobros;
    const totalSalidas = row.total_gastos + row.total_regalos + row.total_premios + row.total_deudas + row.total_transferencias;
    const totalGeneral = row.saldo_inicial + totalIngresos - totalSalidas;
    const diferencia = row.efectivo_real - totalGeneral;

    console.log('--- Test Run Calculations ---');
    console.log(`Saldo Inicial: ${row.saldo_inicial} (Expected: 10000.0)`);
    console.log(`Total Ventas: ${row.total_ventas} (Expected: 4000.0)`);
    console.log(`Total Cobros: ${row.total_cobros} (Expected: 2000.0)`);
    console.log(`Total Ingresos: ${totalIngresos} (Expected: 6000.0)`);
    console.log(`Total Gastos: ${row.total_gastos} (Expected: 500.0)`);
    console.log(`Total Regalos: ${row.total_regalos} (Expected: 100.0)`);
    console.log(`Total Premios: ${row.total_premios} (Expected: 3000.0)`);
    console.log(`Total Deudas: ${row.total_deudas} (Expected: 400.0)`);
    console.log(`Total Transferencias: ${row.total_transferencias} (Expected: 800.0)`);
    console.log(`Total Salidas: ${totalSalidas} (Expected: 4800.0)`);
    console.log(`Expected Cash (Total General): ${totalGeneral} (Expected: 11200.0)`);
    console.log(`Actual Cash (Efectivo Real): ${row.efectivo_real} (Expected: 11200.0)`);
    console.log(`Diferencia: ${diferencia} (Expected: 0.0)`);

    // Assertions
    if (row.total_ventas !== 4000) throw new Error('Assertion failed: total_ventas !== 4000');
    if (row.total_cobros !== 2000) throw new Error('Assertion failed: total_cobros !== 2000');
    if (totalIngresos !== 6000) throw new Error('Assertion failed: totalIngresos !== 6000');
    if (row.total_gastos !== 500) throw new Error('Assertion failed: total_gastos !== 500');
    if (row.total_regalos !== 100) throw new Error('Assertion failed: total_regalos !== 100');
    if (row.total_premios !== 3000) throw new Error('Assertion failed: total_premios !== 3000');
    if (row.total_deudas !== 400) throw new Error('Assertion failed: total_deudas !== 400');
    if (row.total_transferencias !== 800) throw new Error('Assertion failed: total_transferencias !== 800');
    if (totalSalidas !== 4800) throw new Error('Assertion failed: totalSalidas !== 4800');
    if (totalGeneral !== 11200) throw new Error('Assertion failed: totalGeneral !== 11200');
    if (diferencia !== 0) throw new Error('Assertion failed: diferencia !== 0');

    console.log('SUCCESS: All backend math assertions passed!');
    
    // Clean up test db file
    db.close(() => {
      fs.unlinkSync(testDbPath);
      console.log('Cleanup finished successfully.');
    });

  } catch (err) {
    console.error('TEST FAILED:', err);
    process.exit(1);
  }
};

runTests();
