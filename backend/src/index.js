const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { initDb, db, dbGet, dbRun, dbAll, seedDefaultCategories } = require('./db');
const { startAutoBackup, doBackup, listBackups, getBackupPath } = require('./backup');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'cambia-este-secreto-en-produccion';
if (JWT_SECRET === 'cambia-este-secreto-en-produccion') {
  console.warn('ADVERTENCIA: usando JWT_SECRET por defecto. Definí la variable de entorno JWT_SECRET en producción.');
}

// Default games to pre-populate when a new sheet is initialized
const DEFAULT_JUEGOS = ['Ventas'];

// ---------- Date helpers ----------
const todayStr = () => new Date().toISOString().slice(0, 10);
const addMonths = (dateStr, n) => {
  const d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
};

// ---------- Auth middleware ----------
function authRequired(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado', code: 'NO_AUTH' });
  try {
    req.auth = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada', code: 'BAD_TOKEN' });
  }
}

async function loadAgencia(req, res, next) {
  try {
    const ag = await dbGet(
      'SELECT id, nombre, email, es_admin, activo, pagado_hasta FROM agencias WHERE id = ?',
      [req.auth.id]
    );
    if (!ag) return res.status(401).json({ error: 'Cuenta no encontrada', code: 'NO_ACCOUNT' });
    req.agencia = ag;
    next();
  } catch (err) {
    console.error('Error loading agencia:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

function licenciaVigente(req, res, next) {
  const ag = req.agencia;
  if (ag.es_admin) return next();
  if (!ag.activo) {
    return res.status(403).json({ error: 'Tu cuenta está desactivada. Contactá al administrador.', code: 'INACTIVE' });
  }
  if (!ag.pagado_hasta || ag.pagado_hasta < todayStr()) {
    return res.status(403).json({
      error: 'Tu suscripción venció. Contactá al administrador para renovarla.',
      code: 'EXPIRED',
      pagado_hasta: ag.pagado_hasta
    });
  }
  next();
}

function adminRequired(req, res, next) {
  if (!req.agencia || !req.agencia.es_admin) {
    return res.status(403).json({ error: 'Solo el administrador puede realizar esta acción.', code: 'NOT_ADMIN' });
  }
  next();
}

// Guard stack for regular app data endpoints
const dataGuard = [authRequired, loadAgencia, licenciaVigente];

// Helper to wrap db operations in a transaction
const runTransaction = async (operations) => {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run('BEGIN TRANSACTION;', async (err) => {
        if (err) return reject(err);
        try {
          const result = await operations();
          db.run('COMMIT;', (commitErr) => {
            if (commitErr) reject(commitErr);
            else resolve(result);
          });
        } catch (opErr) {
          db.run('ROLLBACK;', () => {
            reject(opErr);
          });
        }
      });
    });
  });
};

// ============================================================
// AUTH
// ============================================================
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email y contraseña son obligatorios.' });
  }
  try {
    const ag = await dbGet('SELECT * FROM agencias WHERE email = ?', [String(email).toLowerCase().trim()]);
    if (!ag || !bcrypt.compareSync(password, ag.password_hash)) {
      return res.status(401).json({ error: 'Email o contraseña incorrectos.' });
    }
    const token = jwt.sign({ id: ag.id, nombre: ag.nombre, es_admin: ag.es_admin }, JWT_SECRET, { expiresIn: '30d' });
    res.json({
      token,
      agencia: {
        id: ag.id,
        nombre: ag.nombre,
        email: ag.email,
        es_admin: ag.es_admin,
        activo: ag.activo,
        pagado_hasta: ag.pagado_hasta
      }
    });
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Current account info (used by the frontend on load)
app.get('/api/auth/me', authRequired, loadAgencia, (req, res) => {
  const ag = req.agencia;
  const vencida = !ag.es_admin && (!ag.activo || !ag.pagado_hasta || ag.pagado_hasta < todayStr());
  res.json({ ...ag, vencida });
});

// Change own password
app.post('/api/auth/password', authRequired, loadAgencia, async (req, res) => {
  const { actual, nueva } = req.body;
  if (!nueva || String(nueva).length < 6) {
    return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
  }
  try {
    const full = await dbGet('SELECT password_hash FROM agencias WHERE id = ?', [req.agencia.id]);
    if (!bcrypt.compareSync(actual || '', full.password_hash)) {
      return res.status(400).json({ error: 'La contraseña actual es incorrecta.' });
    }
    await dbRun('UPDATE agencias SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(nueva, 10), req.agencia.id]);
    res.json({ message: 'Contraseña actualizada correctamente.' });
  } catch (error) {
    console.error('Error cambiando contraseña:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ============================================================
// ADMIN (super-admin only)
// ============================================================
app.use('/api/admin', authRequired, loadAgencia, adminRequired);

app.get('/api/admin/agencias', async (req, res) => {
  try {
    const rows = await dbAll(
      `SELECT id, nombre, email, activo, pagado_hasta, created_at
       FROM agencias WHERE es_admin = 0 ORDER BY nombre ASC`
    );
    const hoy = todayStr();
    const data = rows.map(r => ({
      ...r,
      vencida: !r.activo || !r.pagado_hasta || r.pagado_hasta < hoy
    }));
    res.json(data);
  } catch (error) {
    console.error('Error listando agencias:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/admin/agencias', async (req, res) => {
  const { nombre, email, password, meses } = req.body;
  if (!nombre || !nombre.trim() || !email || !email.trim() || !password) {
    return res.status(400).json({ error: 'Nombre, email y contraseña son obligatorios.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
  }
  const m = Math.max(1, parseInt(meses) || 1);
  try {
    const hash = bcrypt.hashSync(password, 10);
    const pagadoHasta = addMonths(todayStr(), m);
    const r = await dbRun(
      'INSERT INTO agencias (nombre, email, password_hash, es_admin, activo, pagado_hasta) VALUES (?, ?, ?, 0, 1, ?)',
      [nombre.trim(), String(email).toLowerCase().trim(), hash, pagadoHasta]
    );
    await seedDefaultCategories(r.lastID);
    res.status(201).json({ id: r.lastID, nombre: nombre.trim(), email: String(email).toLowerCase().trim(), pagado_hasta: pagadoHasta });
  } catch (error) {
    if (error.message && error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'Ya existe una agencia con ese email.' });
    }
    console.error('Error creando agencia:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/admin/agencias/:id/renovar', async (req, res) => {
  const { id } = req.params;
  const m = Math.max(1, parseInt(req.body?.meses) || 1);
  try {
    const ag = await dbGet('SELECT id, pagado_hasta FROM agencias WHERE id = ? AND es_admin = 0', [id]);
    if (!ag) return res.status(404).json({ error: 'Agencia no encontrada.' });
    const hoy = todayStr();
    const base = ag.pagado_hasta && ag.pagado_hasta >= hoy ? ag.pagado_hasta : hoy;
    const nuevo = addMonths(base, m);
    await dbRun('UPDATE agencias SET pagado_hasta = ?, activo = 1 WHERE id = ?', [nuevo, id]);
    res.json({ message: 'Suscripción renovada.', pagado_hasta: nuevo });
  } catch (error) {
    console.error('Error renovando agencia:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/admin/agencias/:id/estado', async (req, res) => {
  const { id } = req.params;
  const activo = req.body?.activo ? 1 : 0;
  try {
    const ag = await dbGet('SELECT id FROM agencias WHERE id = ? AND es_admin = 0', [id]);
    if (!ag) return res.status(404).json({ error: 'Agencia no encontrada.' });
    await dbRun('UPDATE agencias SET activo = ? WHERE id = ?', [activo, id]);
    res.json({ message: activo ? 'Agencia activada.' : 'Agencia desactivada.' });
  } catch (error) {
    console.error('Error cambiando estado:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/admin/agencias/:id/password', async (req, res) => {
  const { id } = req.params;
  const { password } = req.body;
  if (!password || String(password).length < 6) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
  }
  try {
    const ag = await dbGet('SELECT id FROM agencias WHERE id = ? AND es_admin = 0', [id]);
    if (!ag) return res.status(404).json({ error: 'Agencia no encontrada.' });
    await dbRun('UPDATE agencias SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(password, 10), id]);
    res.json({ message: 'Contraseña restablecida.' });
  } catch (error) {
    console.error('Error restableciendo contraseña:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/api/admin/agencias/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const ag = await dbGet('SELECT id FROM agencias WHERE id = ? AND es_admin = 0', [id]);
    if (!ag) return res.status(404).json({ error: 'Agencia no encontrada.' });
    await runTransaction(async () => {
      // Child rows of cajas cascade via FK; remove cajas, then agency-scoped lists
      await dbRun('DELETE FROM caja_diaria WHERE agencia_id = ?', [id]);
      await dbRun('DELETE FROM cuentas_gasto WHERE agencia_id = ?', [id]);
      await dbRun('DELETE FROM deudores WHERE agencia_id = ?', [id]);
      await dbRun('DELETE FROM agencias WHERE id = ?', [id]);
    });
    res.json({ message: 'Agencia y todos sus datos eliminados.' });
  } catch (error) {
    console.error('Error eliminando agencia:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Backups (super-admin)
app.get('/api/admin/backups', async (req, res) => {
  try {
    res.json(listBackups());
  } catch (error) {
    console.error('Error listando backups:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/admin/backup', async (req, res) => {
  try {
    const dest = await doBackup();
    if (!dest) return res.status(500).json({ error: 'No se pudo crear la copia.' });
    res.json({ message: 'Copia de seguridad creada.', backups: listBackups() });
  } catch (error) {
    console.error('Error creando backup:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/admin/backup/download/:nombre', (req, res) => {
  const p = getBackupPath(req.params.nombre);
  if (!p) return res.status(404).json({ error: 'Copia no encontrada.' });
  res.download(p, req.params.nombre);
});

// ============================================================
// CAJA (tenant-scoped)
// ============================================================
// GET /api/caja/:fecha - Fetch or initialize daily cash register with shifts
app.get('/api/caja/:fecha', ...dataGuard, async (req, res) => {
  const { fecha } = req.params;
  const { caja_id } = req.query;
  const agId = req.agencia.id;

  try {
    let shifts = await dbAll('SELECT id, fecha, nombre, saldo_inicial, efectivo_real, cerrado FROM caja_diaria WHERE fecha = ? AND agencia_id = ? ORDER BY id ASC', [fecha, agId]);

    if (shifts.length === 0) {
      const prevDay = await dbGet(
        'SELECT efectivo_real FROM caja_diaria WHERE fecha < ? AND agencia_id = ? ORDER BY fecha DESC, id DESC LIMIT 1',
        [fecha, agId]
      );
      const defaultSaldoInicial = prevDay ? prevDay.efectivo_real : 0;

      const result = await dbRun(
        "INSERT INTO caja_diaria (agencia_id, fecha, nombre, saldo_inicial, efectivo_real, cerrado) VALUES (?, ?, 'Caja 1', ?, 0, 0)",
        [agId, fecha, defaultSaldoInicial]
      );
      const newId = result.lastID;
      for (const juego of DEFAULT_JUEGOS) {
        await dbRun('INSERT INTO ventas (caja_id, juego, importe) VALUES (?, ?, 0)', [newId, juego]);
      }

      shifts = await dbAll('SELECT id, fecha, nombre, saldo_inicial, efectivo_real, cerrado FROM caja_diaria WHERE fecha = ? AND agencia_id = ? ORDER BY id ASC', [fecha, agId]);
    }

    let activeShift = null;
    if (caja_id) {
      activeShift = shifts.find(s => s.id === parseInt(caja_id));
    }
    if (!activeShift) {
      activeShift = shifts[0];
    }

    const cajaId = activeShift.id;

    // Auto-sync starting balance with previous shift's ending balance (within this agency)
    const prevShift = await dbGet(
      'SELECT efectivo_real FROM caja_diaria WHERE agencia_id = ? AND ((fecha < ?) OR (fecha = ? AND id < ?)) ORDER BY fecha DESC, id DESC LIMIT 1',
      [agId, activeShift.fecha, activeShift.fecha, cajaId]
    );
    const hasPrev = !!prevShift;
    if (prevShift) {
      const expectedSaldoInicial = prevShift.efectivo_real;
      if (activeShift.saldo_inicial !== expectedSaldoInicial) {
        await dbRun('UPDATE caja_diaria SET saldo_inicial = ? WHERE id = ?', [expectedSaldoInicial, cajaId]);
        activeShift.saldo_inicial = expectedSaldoInicial;
        const inList = shifts.find(s => s.id === cajaId);
        if (inList) inList.saldo_inicial = expectedSaldoInicial;
      }
    }

    const ventas = await dbAll('SELECT id, juego, importe FROM ventas WHERE caja_id = ? ORDER BY id', [cajaId]);
    const transferencias = await dbAll('SELECT id, concepto, importe FROM transferencias WHERE caja_id = ? ORDER BY id', [cajaId]);
    const gastos = await dbAll('SELECT id, descripcion, importe, medio_pago FROM gastos WHERE caja_id = ? ORDER BY id', [cajaId]);
    const auxiliares = await dbAll('SELECT id, tipo, nombre_apellido, importe, metodo_pago FROM movimientos_auxiliares WHERE caja_id = ? ORDER BY id', [cajaId]);

    res.json({
      cajas: shifts,
      activeCaja: {
        ...activeShift,
        has_prev: hasPrev,
        ventas,
        transferencias,
        gastos,
        movimientos_auxiliares: auxiliares
      }
    });
  } catch (error) {
    console.error('Error fetching/initializing daily sheet:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/caja/:fecha/nueva - Open a new cash register shift on the same day
app.post('/api/caja/:fecha/nueva', ...dataGuard, async (req, res) => {
  const { fecha } = req.params;
  const { nombre } = req.body;
  const agId = req.agencia.id;
  if (!nombre || nombre.trim() === '') {
    return res.status(400).json({ error: 'El nombre del turno/caja es obligatorio' });
  }
  const shiftName = nombre.trim();

  try {
    const existing = await dbGet('SELECT id FROM caja_diaria WHERE fecha = ? AND nombre = ? AND agencia_id = ?', [fecha, shiftName, agId]);
    if (existing) {
      return res.status(400).json({ error: `Ya existe un turno llamado "${shiftName}" para este día.` });
    }

    const prevCaja = await dbGet(
      'SELECT efectivo_real FROM caja_diaria WHERE fecha <= ? AND agencia_id = ? ORDER BY fecha DESC, id DESC LIMIT 1',
      [fecha, agId]
    );
    const defaultSaldoInicial = prevCaja ? prevCaja.efectivo_real : 0;

    const insertResult = await dbRun(
      'INSERT INTO caja_diaria (agencia_id, fecha, nombre, saldo_inicial, efectivo_real, cerrado) VALUES (?, ?, ?, ?, 0, 0)',
      [agId, fecha, shiftName, defaultSaldoInicial]
    );
    const newId = insertResult.lastID;
    for (const juego of DEFAULT_JUEGOS) {
      await dbRun('INSERT INTO ventas (caja_id, juego, importe) VALUES (?, ?, 0)', [newId, juego]);
    }

    res.json({ message: 'Nueva caja creada correctamente', id: newId });
  } catch (error) {
    console.error('Error creating new shift:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/caja/id/:id/save - Save cash register details by ID
app.post('/api/caja/id/:id/save', ...dataGuard, async (req, res) => {
  const { id } = req.params;
  const agId = req.agencia.id;
  const { saldo_inicial, efectivo_real, ventas, transferencias, gastos, movimientos_auxiliares } = req.body;

  try {
    const sheet = await dbGet('SELECT id, cerrado, fecha FROM caja_diaria WHERE id = ? AND agencia_id = ?', [id, agId]);
    if (!sheet) {
      return res.status(404).json({ error: 'Cash register sheet not found' });
    }
    if (sheet.cerrado === 1) {
      return res.status(400).json({ error: 'Esta caja está cerrada y no puede ser modificada' });
    }

    const cajaId = sheet.id;

    await runTransaction(async () => {
      await dbRun('UPDATE caja_diaria SET saldo_inicial = ?, efectivo_real = ? WHERE id = ?', [saldo_inicial, efectivo_real, cajaId]);

      // Cascade: update the next shift's starting balance (within this agency)
      const nextShift = await dbGet(
        'SELECT id FROM caja_diaria WHERE agencia_id = ? AND ((fecha > ?) OR (fecha = ? AND id > ?)) ORDER BY fecha ASC, id ASC LIMIT 1',
        [agId, sheet.fecha, sheet.fecha, cajaId]
      );
      if (nextShift) {
        await dbRun('UPDATE caja_diaria SET saldo_inicial = ? WHERE id = ?', [efectivo_real, nextShift.id]);
      }

      await dbRun('DELETE FROM ventas WHERE caja_id = ?', [cajaId]);
      if (ventas && ventas.length > 0) {
        for (const v of ventas) {
          await dbRun('INSERT INTO ventas (caja_id, juego, importe) VALUES (?, ?, ?)', [cajaId, v.juego, v.importe]);
        }
      }

      await dbRun('DELETE FROM transferencias WHERE caja_id = ?', [cajaId]);
      if (transferencias && transferencias.length > 0) {
        for (const t of transferencias) {
          await dbRun('INSERT INTO transferencias (caja_id, concepto, importe) VALUES (?, ?, ?)', [cajaId, t.concepto, t.importe]);
        }
      }

      await dbRun('DELETE FROM gastos WHERE caja_id = ?', [cajaId]);
      if (gastos && gastos.length > 0) {
        for (const g of gastos) {
          await dbRun('INSERT INTO gastos (caja_id, descripcion, importe, medio_pago) VALUES (?, ?, ?, ?)', [cajaId, g.descripcion, g.importe, g.medio_pago || 'EFECTIVO']);
        }
      }

      await dbRun('DELETE FROM movimientos_auxiliares WHERE caja_id = ?', [cajaId]);
      if (movimientos_auxiliares && movimientos_auxiliares.length > 0) {
        for (const aux of movimientos_auxiliares) {
          await dbRun(
            'INSERT INTO movimientos_auxiliares (caja_id, tipo, nombre_apellido, importe, metodo_pago) VALUES (?, ?, ?, ?, ?)',
            [cajaId, aux.tipo, aux.nombre_apellido || null, aux.importe, aux.metodo_pago || 'EFECTIVO']
          );
        }
      }
    });

    res.json({ message: 'Cash register details saved successfully' });
  } catch (error) {
    console.error('Error saving daily sheet:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/caja/id/:id/close - Lock/Close cash register by ID
app.post('/api/caja/id/:id/close', ...dataGuard, async (req, res) => {
  const { id } = req.params;
  const agId = req.agencia.id;
  try {
    const sheet = await dbGet('SELECT id FROM caja_diaria WHERE id = ? AND agencia_id = ?', [id, agId]);
    if (!sheet) {
      return res.status(404).json({ error: 'Cash register sheet not found' });
    }
    await dbRun('UPDATE caja_diaria SET cerrado = 1 WHERE id = ?', [id]);
    res.json({ message: 'Cash register closed and locked successfully' });
  } catch (error) {
    console.error('Error closing daily sheet:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/caja/id/:id - Delete latest cash register shift (within this agency)
app.delete('/api/caja/id/:id', ...dataGuard, async (req, res) => {
  const { id } = req.params;
  const agId = req.agencia.id;
  try {
    const targetShift = await dbGet('SELECT id, fecha, nombre FROM caja_diaria WHERE id = ? AND agencia_id = ?', [id, agId]);
    if (!targetShift) {
      return res.status(404).json({ error: 'La caja especificada no existe.' });
    }

    const latestShift = await dbGet('SELECT id, fecha, nombre FROM caja_diaria WHERE agencia_id = ? ORDER BY fecha DESC, id DESC LIMIT 1', [agId]);
    if (latestShift && latestShift.id !== parseInt(id)) {
      return res.status(400).json({
        error: `No se puede eliminar esta caja. Solo se puede borrar la última caja registrada (${latestShift.fecha} - ${latestShift.nombre}).`
      });
    }

    await dbRun('DELETE FROM caja_diaria WHERE id = ?', [id]);
    res.json({ message: 'Caja eliminada correctamente.' });
  } catch (error) {
    console.error('Error deleting daily sheet:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ============================================================
// RESÚMENES / REPORTES (tenant-scoped)
// ============================================================
// GET /api/cuentas-gasto/resumen - Expenses summary by category
app.get('/api/cuentas-gasto/resumen', ...dataGuard, async (req, res) => {
  const { fecha_inicio, fecha_fin } = req.query;
  const agId = req.agencia.id;

  const buildClauses = () => {
    const clauses = ['c.agencia_id = ?'];
    const params = [agId];
    if (fecha_inicio) { clauses.push('c.fecha >= ?'); params.push(fecha_inicio); }
    if (fecha_fin) { clauses.push('c.fecha <= ?'); params.push(fecha_fin); }
    return { where: ' WHERE ' + clauses.join(' AND '), params };
  };

  try {
    const a = buildClauses();
    const resumen = await dbAll(
      `SELECT g.descripcion as cuenta, COUNT(g.id) as cantidad_transacciones, SUM(g.importe) as total_gastado
       FROM gastos g JOIN caja_diaria c ON g.caja_id = c.id${a.where}
       GROUP BY g.descripcion ORDER BY total_gastado DESC`,
      a.params
    );

    const b = buildClauses();
    const detalles = await dbAll(
      `SELECT g.id, g.descripcion as cuenta, g.importe, c.fecha, c.nombre as caja_nombre
       FROM gastos g JOIN caja_diaria c ON g.caja_id = c.id${b.where}
       ORDER BY c.fecha DESC, c.id DESC, g.id DESC`,
      b.params
    );

    res.json({ resumen, detalles });
  } catch (error) {
    console.error('Error fetching expenses summary:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/comision - Accumulated commission (14.99% of total ventas) for this agency
app.get('/api/comision', ...dataGuard, async (req, res) => {
  const TASA_COMISION = 0.1499;
  const agId = req.agencia.id;
  try {
    const totalRow = await dbGet(
      `SELECT COALESCE(SUM(v.importe), 0) as total_ventas
       FROM ventas v JOIN caja_diaria c ON v.caja_id = c.id WHERE c.agencia_id = ?`,
      [agId]
    );
    const totalVentas = totalRow?.total_ventas || 0;
    const comisionAcumulada = totalVentas * TASA_COMISION;

    const porCaja = await dbAll(
      `SELECT c.id, c.fecha, c.nombre,
        COALESCE(SUM(v.importe), 0) as ventas_caja,
        COALESCE(SUM(v.importe), 0) * ${TASA_COMISION} as comision_caja
       FROM caja_diaria c LEFT JOIN ventas v ON v.caja_id = c.id
       WHERE c.agencia_id = ?
       GROUP BY c.id ORDER BY c.fecha DESC, c.id DESC`,
      [agId]
    );

    res.json({ tasa: TASA_COMISION, total_ventas: totalVentas, comision_acumulada: comisionAcumulada, por_caja: porCaja });
  } catch (error) {
    console.error('Error fetching commission data:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/historial - Closed/open cash sheets with aggregate calculations
app.get('/api/historial', ...dataGuard, async (req, res) => {
  const agId = req.agencia.id;
  try {
    const query = `
      SELECT
        c.id, c.fecha, c.nombre, c.saldo_inicial, c.efectivo_real, c.cerrado,
        (SELECT COALESCE(SUM(importe), 0) FROM ventas WHERE caja_id = c.id) as total_ventas,
        (SELECT COALESCE(SUM(importe), 0) FROM transferencias WHERE caja_id = c.id) as transferencias_recibidas,
        (SELECT COALESCE(SUM(importe), 0) FROM gastos WHERE caja_id = c.id) as total_gastos,
        (SELECT COALESCE(SUM(importe), 0) FROM gastos WHERE caja_id = c.id AND medio_pago = 'TRANSFERENCIA') as gastos_transferencia,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'COBRO') as total_cobros,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'COBRO' AND metodo_pago = 'TRANSFERENCIA') as cobros_transferencia,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'DEUDA') as total_deudas,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'REGALO') as total_regalos,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'PREMIO') as total_premios,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'PREMIO' AND metodo_pago = 'TRANSFERENCIA') as premios_transferencia,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE caja_id = c.id AND tipo = 'PREMIO' AND (metodo_pago IS NULL OR metodo_pago = 'EFECTIVO')) as premios_efectivo
      FROM caja_diaria c
      WHERE c.agencia_id = ?
      ORDER BY c.fecha DESC, c.id DESC
    `;
    const rows = await dbAll(query, [agId]);

    const processedRows = rows.map(r => {
      const cobrosEfectivo = r.total_cobros - r.cobros_transferencia;
      const gastosEfectivo = r.total_gastos - r.gastos_transferencia;
      // Efectivo (caja física)
      const ventasEfectivo = r.total_ventas - r.transferencias_recibidas - r.total_deudas;
      const ingresoEfectivo = ventasEfectivo + cobrosEfectivo;
      const salidaEfectivo = gastosEfectivo + r.premios_efectivo + r.total_regalos;
      const totalGeneral = r.saldo_inicial + ingresoEfectivo - salidaEfectivo;
      const diferencia = r.efectivo_real - totalGeneral;
      // Banco
      const bancoMovimiento = (r.transferencias_recibidas + r.cobros_transferencia) - (r.gastos_transferencia + r.premios_transferencia);
      const totalIngresos = r.total_ventas + r.total_cobros;
      return {
        ...r,
        total_transferencias: r.transferencias_recibidas,
        total_ingresos: totalIngresos,
        total_general: totalGeneral,
        banco_movimiento: bancoMovimiento,
        diferencia
      };
    });

    res.json(processedRows);
  } catch (error) {
    console.error('Error fetching history:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/resumen-mensual?mes=YYYY-MM - Monthly P&L + current cash/bank position
app.get('/api/resumen-mensual', ...dataGuard, async (req, res) => {
  const agId = req.agencia.id;
  const TASA_COMISION = 0.1499;
  const mes = (req.query.mes && /^\d{4}-\d{2}$/.test(req.query.mes)) ? req.query.mes : todayStr().slice(0, 7);
  const like = `${mes}-%`;
  try {
    // ----- Monthly aggregates (cajas of the selected month) -----
    const ventasRow = await dbGet('SELECT COALESCE(SUM(v.importe),0) t FROM ventas v JOIN caja_diaria c ON v.caja_id = c.id WHERE c.agencia_id = ? AND c.fecha LIKE ?', [agId, like]);
    const gastosRow = await dbGet('SELECT COALESCE(SUM(g.importe),0) t FROM gastos g JOIN caja_diaria c ON g.caja_id = c.id WHERE c.agencia_id = ? AND c.fecha LIKE ?', [agId, like]);
    // El pago al mayorista es salida de efectivo pero NO es un costo que afecte el resultado del mes
    const mayoristaRow = await dbGet("SELECT COALESCE(SUM(g.importe),0) t FROM gastos g JOIN caja_diaria c ON g.caja_id = c.id WHERE c.agencia_id = ? AND c.fecha LIKE ? AND g.descripcion = 'Pago Mayorista'", [agId, like]);
    const transfRow = await dbGet('SELECT COALESCE(SUM(t.importe),0) t FROM transferencias t JOIN caja_diaria c ON t.caja_id = c.id WHERE c.agencia_id = ? AND c.fecha LIKE ?', [agId, like]);
    const auxRow = await dbGet(
      `SELECT
         COALESCE(SUM(CASE WHEN m.tipo='REGALO' THEN m.importe ELSE 0 END),0) regalos,
         COALESCE(SUM(CASE WHEN m.tipo='PREMIO' THEN m.importe ELSE 0 END),0) premios,
         COALESCE(SUM(CASE WHEN m.tipo='COBRO'  THEN m.importe ELSE 0 END),0) cobros
       FROM movimientos_auxiliares m JOIN caja_diaria c ON m.caja_id = c.id
       WHERE c.agencia_id = ? AND c.fecha LIKE ?`,
      [agId, like]
    );

    const ventas_mes = ventasRow.t;
    const comision_mes = ventas_mes * TASA_COMISION;
    const gastos_mes = gastosRow.t;
    const pago_mayorista_mes = mayoristaRow.t;
    const regalos_mes = auxRow.regalos;
    const premios_mes = auxRow.premios;
    const transferencias_mes = transfRow.t;
    const cobros_mes = auxRow.cobros;
    // Egresos que reducen la ganancia: gastos (sin el pago al mayorista) + regalos/vales
    const egresos_mes = (gastos_mes - pago_mayorista_mes) + regalos_mes;
    const resultado_mes = comision_mes - egresos_mes;

    // ----- Current cash: efectivo_real of the latest caja overall -----
    const latest = await dbGet('SELECT efectivo_real FROM caja_diaria WHERE agencia_id = ? ORDER BY fecha DESC, id DESC LIMIT 1', [agId]);
    const efectivo_actual = latest ? latest.efectivo_real : 0;

    // ----- Current bank position (from zero, all-time) -----
    // Entradas al banco: pagos de clientes por transferencia + cobros de fiado por transferencia
    const bancoCobros = await dbGet("SELECT COALESCE(SUM(m.importe),0) t FROM movimientos_auxiliares m JOIN caja_diaria c ON m.caja_id = c.id WHERE c.agencia_id = ? AND m.tipo = 'COBRO' AND m.metodo_pago = 'TRANSFERENCIA'", [agId]);
    const bancoTransf = await dbGet('SELECT COALESCE(SUM(t.importe),0) t FROM transferencias t JOIN caja_diaria c ON t.caja_id = c.id WHERE c.agencia_id = ?', [agId]);
    // Salidas del banco: gastos pagados por transferencia + premios pagados por transferencia
    const bancoGastos = await dbGet("SELECT COALESCE(SUM(g.importe),0) t FROM gastos g JOIN caja_diaria c ON g.caja_id = c.id WHERE c.agencia_id = ? AND g.medio_pago = 'TRANSFERENCIA'", [agId]);
    const bancoPremios = await dbGet("SELECT COALESCE(SUM(m.importe),0) t FROM movimientos_auxiliares m JOIN caja_diaria c ON m.caja_id = c.id WHERE c.agencia_id = ? AND m.tipo = 'PREMIO' AND m.metodo_pago = 'TRANSFERENCIA'", [agId]);
    const banco_actual = (bancoCobros.t + bancoTransf.t) - (bancoGastos.t + bancoPremios.t);

    res.json({
      mes,
      ventas_mes, comision_mes,
      gastos_mes, pago_mayorista_mes, regalos_mes, premios_mes, transferencias_mes, cobros_mes,
      egresos_mes, resultado_mes,
      efectivo_actual, banco_actual
    });
  } catch (error) {
    console.error('Error fetching monthly summary:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ============================================================
// CUENTAS DE GASTO (tenant-scoped)
// ============================================================
app.get('/api/cuentas-gasto', ...dataGuard, async (req, res) => {
  try {
    const rows = await dbAll('SELECT id, nombre FROM cuentas_gasto WHERE agencia_id = ? ORDER BY nombre ASC', [req.agencia.id]);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching expense accounts:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/cuentas-gasto', ...dataGuard, async (req, res) => {
  const { nombre } = req.body;
  if (!nombre || nombre.trim() === '') {
    return res.status(400).json({ error: 'Name is required' });
  }
  try {
    const result = await dbRun('INSERT INTO cuentas_gasto (agencia_id, nombre) VALUES (?, ?)', [req.agencia.id, nombre.trim()]);
    res.status(201).json({ id: result.lastID, nombre: nombre.trim() });
  } catch (error) {
    if (error.message && error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'Category already exists' });
    }
    console.error('Error creating expense account:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/api/cuentas-gasto/:id', ...dataGuard, async (req, res) => {
  const { id } = req.params;
  try {
    await dbRun('DELETE FROM cuentas_gasto WHERE id = ? AND agencia_id = ?', [id, req.agencia.id]);
    res.json({ message: 'Expense account deleted successfully' });
  } catch (error) {
    console.error('Error deleting expense account:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ============================================================
// DEUDORES (tenant-scoped)
// ============================================================
app.get('/api/deudores', ...dataGuard, async (req, res) => {
  try {
    const rows = await dbAll('SELECT id, nombre FROM deudores WHERE agencia_id = ? ORDER BY nombre ASC', [req.agencia.id]);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching debtors:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/deudores', ...dataGuard, async (req, res) => {
  const { nombre } = req.body;
  if (!nombre || nombre.trim() === '') {
    return res.status(400).json({ error: 'Name is required' });
  }
  try {
    const result = await dbRun('INSERT INTO deudores (agencia_id, nombre) VALUES (?, ?)', [req.agencia.id, nombre.trim()]);
    res.status(201).json({ id: result.lastID, nombre: nombre.trim() });
  } catch (error) {
    if (error.message && error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'Debtor already exists' });
    }
    console.error('Error creating debtor:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/api/deudores/:id', ...dataGuard, async (req, res) => {
  const { id } = req.params;
  try {
    await dbRun('DELETE FROM deudores WHERE id = ? AND agencia_id = ?', [id, req.agencia.id]);
    res.json({ message: 'Debtor deleted successfully' });
  } catch (error) {
    console.error('Error deleting debtor:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/deudores/saldos - Debtors with aggregate debt/payment balances
app.get('/api/deudores/saldos', ...dataGuard, async (req, res) => {
  const agId = req.agencia.id;
  try {
    const query = `
      SELECT
        d.id, d.nombre,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE nombre_apellido = d.nombre AND tipo = 'DEUDA' AND caja_id IN (SELECT id FROM caja_diaria WHERE agencia_id = ?)) as total_deuda,
        (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE nombre_apellido = d.nombre AND tipo = 'COBRO' AND caja_id IN (SELECT id FROM caja_diaria WHERE agencia_id = ?)) as total_cobro,
        ((SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE nombre_apellido = d.nombre AND tipo = 'DEUDA' AND caja_id IN (SELECT id FROM caja_diaria WHERE agencia_id = ?)) -
         (SELECT COALESCE(SUM(importe), 0) FROM movimientos_auxiliares WHERE nombre_apellido = d.nombre AND tipo = 'COBRO' AND caja_id IN (SELECT id FROM caja_diaria WHERE agencia_id = ?))) as saldo
      FROM deudores d
      WHERE d.agencia_id = ?
      ORDER BY d.nombre ASC
    `;
    const rows = await dbAll(query, [agId, agId, agId, agId, agId]);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching debtors balances:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/deudores/:nombre/historial - Transaction history for a debtor
app.get('/api/deudores/:nombre/historial', ...dataGuard, async (req, res) => {
  const { nombre } = req.params;
  const agId = req.agencia.id;
  try {
    const query = `
      SELECT m.id, m.tipo, m.importe, m.metodo_pago, c.fecha, c.nombre as caja_nombre
      FROM movimientos_auxiliares m
      JOIN caja_diaria c ON m.caja_id = c.id
      WHERE m.nombre_apellido = ? AND m.tipo IN ('DEUDA', 'COBRO') AND c.agencia_id = ?
      ORDER BY c.fecha DESC, c.id DESC, m.id DESC
    `;
    const rows = await dbAll(query, [nombre, agId]);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching debtor history:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Initialize database schema and start server
initDb()
  .then(() => {
    startAutoBackup();
    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database schema:', err);
  });
