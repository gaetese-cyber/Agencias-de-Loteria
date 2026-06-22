const path = require('path');
const fs = require('fs');
const { dbRun } = require('./db');

const SRC_DB = path.resolve(__dirname, '../caja.db');
const BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(__dirname, '../backups');
const KEEP = parseInt(process.env.BACKUP_KEEP) || 14;

function ensureDir() {
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// Borra las copias más viejas y deja solo las últimas KEEP
function prune() {
  try {
    const files = fs.readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith('caja-') && f.endsWith('.db'))
      .sort();
    while (files.length > KEEP) {
      const old = files.shift();
      try { fs.unlinkSync(path.join(BACKUP_DIR, old)); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

// Crea una copia consistente de la base (VACUUM INTO; si falla, copia el archivo)
async function doBackup() {
  ensureDir();
  const dest = path.join(BACKUP_DIR, `caja-${stamp()}.db`);
  try {
    await dbRun(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  } catch (err) {
    // Fallback: copia directa del archivo
    try {
      fs.copyFileSync(SRC_DB, dest);
    } catch (copyErr) {
      console.error('Error al crear backup:', err.message, '/', copyErr.message);
      return null;
    }
  }
  prune();
  console.log('Backup creado:', dest);
  return dest;
}

function listBackups() {
  ensureDir();
  return fs.readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith('caja-') && f.endsWith('.db'))
    .map((f) => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      return { nombre: f, tamano_kb: Math.round(st.size / 1024), fecha: st.mtime.toISOString() };
    })
    .sort((a, b) => b.nombre.localeCompare(a.nombre));
}

// Devuelve la ruta segura de una copia (valida el nombre para evitar acceso a otros archivos)
function getBackupPath(nombre) {
  if (!/^caja-\d{8}-\d{6}\.db$/.test(nombre || '')) return null;
  const p = path.join(BACKUP_DIR, nombre);
  if (!fs.existsSync(p)) return null;
  return p;
}

function startAutoBackup() {
  // Una copia al arrancar y luego cada 24 horas
  doBackup();
  setInterval(doBackup, 24 * 60 * 60 * 1000);
}

module.exports = { doBackup, listBackups, getBackupPath, startAutoBackup, BACKUP_DIR };
