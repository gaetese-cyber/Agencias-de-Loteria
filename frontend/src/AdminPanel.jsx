import { useState, useEffect } from 'react';
import {
  adminListAgencias, adminCreateAgencia, adminRenovarAgencia,
  adminSetEstadoAgencia, adminResetPasswordAgencia, adminDeleteAgencia,
  adminListBackups, adminCreateBackup, adminDownloadBackup
} from './api';

function formatFecha(f) {
  if (!f) return '-';
  const [y, m, d] = f.split('-');
  return `${d}/${m}/${y}`;
}

function formatFechaHora(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function AdminPanel({ account, onLogout }) {
  const [agencias, setAgencias] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // New agency form
  const [showForm, setShowForm] = useState(false);
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [meses, setMeses] = useState(1);

  // Backups
  const [backups, setBackups] = useState([]);
  const [backingUp, setBackingUp] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setAgencias(await adminListAgencias());
      try { setBackups(await adminListBackups()); } catch { /* ignore */ }
    } catch (err) {
      setError(err.message || 'Error al cargar agencias.');
    } finally {
      setLoading(false);
    }
  };

  const handleBackup = async () => {
    setBackingUp(true);
    setError(null);
    try {
      const r = await adminCreateBackup();
      setBackups(r.backups || []);
      flash('Copia de seguridad creada.');
    } catch (err) {
      setError(err.message || 'No se pudo crear la copia.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleDownload = async (nombre) => {
    try {
      const blob = await adminDownloadBackup(nombre);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'No se pudo descargar la copia.');
    }
  };

  useEffect(() => { load(); }, []);

  const flash = (msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 3000);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await adminCreateAgencia({ nombre: nombre.trim(), email: email.trim(), password, meses: Number(meses) || 1 });
      setNombre(''); setEmail(''); setPassword(''); setMeses(1);
      setShowForm(false);
      flash('Agencia creada correctamente.');
      await load();
    } catch (err) {
      setError(err.message || 'Error al crear la agencia.');
    }
  };

  const handleRenovar = async (ag) => {
    const m = parseInt(prompt(`¿Cuántos meses renovar para "${ag.nombre}"?`, '1'));
    if (!m || m < 1) return;
    try {
      const r = await adminRenovarAgencia(ag.id, m);
      flash(`Renovada hasta ${formatFecha(r.pagado_hasta)}.`);
      await load();
    } catch (err) {
      setError(err.message || 'Error al renovar.');
    }
  };

  const handleToggle = async (ag) => {
    try {
      await adminSetEstadoAgencia(ag.id, ag.activo ? 0 : 1);
      flash(ag.activo ? 'Agencia desactivada.' : 'Agencia activada.');
      await load();
    } catch (err) {
      setError(err.message || 'Error al cambiar estado.');
    }
  };

  const handleResetPassword = async (ag) => {
    const nueva = prompt(`Nueva contraseña para "${ag.nombre}" (mín. 6 caracteres):`);
    if (!nueva) return;
    try {
      await adminResetPasswordAgencia(ag.id, nueva);
      flash('Contraseña restablecida.');
    } catch (err) {
      setError(err.message || 'Error al restablecer contraseña.');
    }
  };

  const handleDelete = async (ag) => {
    if (!confirm(`¿Eliminar la agencia "${ag.nombre}" y TODOS sus datos? Esta acción es irreversible.`)) return;
    try {
      await adminDeleteAgencia(ag.id);
      flash('Agencia eliminada.');
      await load();
    } catch (err) {
      setError(err.message || 'Error al eliminar.');
    }
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="brand-section">
          <h1>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--primary)' }}>
              <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
            Panel de Administración
          </h1>
          <span className="brand-tag">SUPER ADMIN</span>
        </div>
        <div className="control-section">
          <span className="account-name">{account?.email}</span>
          <button className="btn btn-secondary" onClick={onLogout}>Cerrar sesión</button>
        </div>
      </header>

      {error && <div className="feedback-message error">{error}</div>}
      {success && <div className="feedback-message success">{success}</div>}

      <div className="tab-content">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700 }}>Agencias ({agencias.length})</h2>
          <button className="btn btn-primary" onClick={() => setShowForm(v => !v)}>
            {showForm ? 'Cancelar' : '+ Nueva Agencia'}
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleCreate} className="admin-form">
            <div className="admin-form-grid">
              <label className="login-label">Nombre de la agencia
                <input className="login-input" value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej: Lotería del Centro" required />
              </label>
              <label className="login-label">Email (para ingresar)
                <input className="login-input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="agencia@correo.com" required />
              </label>
              <label className="login-label">Contraseña inicial
                <input className="login-input" value={password} onChange={e => setPassword(e.target.value)} placeholder="mín. 6 caracteres" required />
              </label>
              <label className="login-label">Meses pagados
                <input className="login-input" type="number" min="1" value={meses} onChange={e => setMeses(e.target.value)} />
              </label>
            </div>
            <button type="submit" className="btn btn-success" style={{ marginTop: 12 }}>Crear Agencia</button>
          </form>
        )}

        <div className="data-table-wrapper" style={{ marginTop: 16, border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Agencia</th>
                <th className="hide-on-mobile">Email</th>
                <th style={{ textAlign: 'center' }}>Estado</th>
                <th style={{ textAlign: 'center' }}>Paga hasta</th>
                <th style={{ textAlign: 'right' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {agencias.map(ag => (
                <tr key={ag.id}>
                  <td style={{ fontWeight: 600 }}>{ag.nombre}</td>
                  <td className="hide-on-mobile" style={{ color: 'var(--text-secondary)' }}>{ag.email}</td>
                  <td style={{ textAlign: 'center' }}>
                    <span className={`status-badge ${ag.vencida ? 'closed' : 'open'}`} style={{ display: 'inline-flex', fontSize: 12, padding: '3px 10px' }}>
                      {!ag.activo ? 'Inactiva' : ag.vencida ? 'Vencida' : 'Al día'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center', color: ag.vencida ? 'var(--error)' : 'var(--text-primary)', fontWeight: 600 }}>
                    {formatFecha(ag.pagado_hasta)}
                  </td>
                  <td>
                    <div className="admin-actions">
                      <button className="btn btn-success" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleRenovar(ag)}>Renovar</button>
                      <button className="btn btn-secondary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleToggle(ag)}>{ag.activo ? 'Desactivar' : 'Activar'}</button>
                      <button className="btn btn-secondary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleResetPassword(ag)}>Clave</button>
                      <button className="btn btn-danger" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleDelete(ag)}>Borrar</button>
                    </div>
                  </td>
                </tr>
              ))}
              {agencias.length === 0 && !loading && (
                <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: 24 }}>Todavía no hay agencias. Creá la primera con "+ Nueva Agencia".</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="tab-content" style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>Copias de seguridad</h2>
            <p className="hint" style={{ margin: '4px 0 0' }}>Se crea una copia automática al iniciar el sistema y cada 24 horas. Se guardan las últimas 14.</p>
          </div>
          <button className="btn btn-primary" onClick={handleBackup} disabled={backingUp}>
            {backingUp ? 'Creando...' : 'Hacer copia ahora'}
          </button>
        </div>
        <div className="data-table-wrapper" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Archivo</th>
                <th style={{ textAlign: 'center' }} className="hide-on-mobile">Fecha y hora</th>
                <th style={{ textAlign: 'right' }} className="hide-on-mobile">Tamaño</th>
                <th style={{ textAlign: 'right' }}>Descargar</th>
              </tr>
            </thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.nombre}>
                  <td style={{ fontWeight: 500 }}>{b.nombre}</td>
                  <td style={{ textAlign: 'center', color: 'var(--text-secondary)' }} className="hide-on-mobile">{formatFechaHora(b.fecha)}</td>
                  <td style={{ textAlign: 'right', color: 'var(--text-muted)' }} className="hide-on-mobile">{b.tamano_kb} KB</td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn btn-secondary" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => handleDownload(b.nombre)}>⬇ Descargar</button>
                  </td>
                </tr>
              ))}
              {backups.length === 0 && (
                <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: 20 }}>Todavía no hay copias.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="hint" style={{ marginTop: 10 }}>Las copias se guardan en la carpeta <b>backend/backups</b> de esta PC. Para más seguridad, copiá esa carpeta a un pendrive o a la nube cada tanto.</p>
      </div>
    </div>
  );
}
