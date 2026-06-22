const API_BASE_URL = `http://${window.location.hostname}:5000/api`;

const TOKEN_KEY = 'loteria_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

// Central fetch wrapper: attaches the auth token, parses JSON and routes
// session problems (401 invalid token / 403 expired subscription) to global events.
async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor. Verificá tu conexión.');
  }

  let data = null;
  const text = await res.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }

  if (!res.ok) {
    const code = data?.code;
    if (res.status === 401) {
      clearToken();
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    } else if (res.status === 403 && (code === 'EXPIRED' || code === 'INACTIVE')) {
      window.dispatchEvent(new CustomEvent('auth:expired', { detail: data }));
    }
    const err = new Error((data && data.error) || 'Error en la solicitud');
    err.code = code;
    err.status = res.status;
    throw err;
  }

  return data;
}

// ---------- Auth ----------
export async function login(email, password) {
  const data = await request('/auth/login', { method: 'POST', body: { email, password } });
  if (data?.token) setToken(data.token);
  return data;
}

export async function fetchMe() {
  return request('/auth/me');
}

export async function changeOwnPassword(actual, nueva) {
  return request('/auth/password', { method: 'POST', body: { actual, nueva } });
}

// ---------- Admin ----------
export async function adminListAgencias() {
  return request('/admin/agencias');
}
export async function adminCreateAgencia(payload) {
  return request('/admin/agencias', { method: 'POST', body: payload });
}
export async function adminRenovarAgencia(id, meses = 1) {
  return request(`/admin/agencias/${id}/renovar`, { method: 'POST', body: { meses } });
}
export async function adminSetEstadoAgencia(id, activo) {
  return request(`/admin/agencias/${id}/estado`, { method: 'POST', body: { activo } });
}
export async function adminResetPasswordAgencia(id, password) {
  return request(`/admin/agencias/${id}/password`, { method: 'POST', body: { password } });
}
export async function adminDeleteAgencia(id) {
  return request(`/admin/agencias/${id}`, { method: 'DELETE' });
}
export async function adminListBackups() {
  return request('/admin/backups');
}
export async function adminCreateBackup() {
  return request('/admin/backup', { method: 'POST' });
}
export async function adminDownloadBackup(nombre) {
  const token = getToken();
  const res = await fetch(`${API_BASE_URL}/admin/backup/download/${encodeURIComponent(nombre)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) throw new Error('No se pudo descargar la copia.');
  return res.blob();
}

// ---------- Caja ----------
export async function fetchCaja(fecha, cajaId = null) {
  const q = cajaId ? `?caja_id=${cajaId}` : '';
  return request(`/caja/${fecha}${q}`);
}
export async function saveCaja(cajaId, data) {
  return request(`/caja/id/${cajaId}/save`, { method: 'POST', body: data });
}
export async function closeCaja(cajaId) {
  return request(`/caja/id/${cajaId}/close`, { method: 'POST' });
}
export async function crearNuevaCaja(fecha, nombre) {
  return request(`/caja/${fecha}/nueva`, { method: 'POST', body: { nombre } });
}
export async function eliminarCaja(cajaId) {
  return request(`/caja/id/${cajaId}`, { method: 'DELETE' });
}

// ---------- Reportes ----------
export async function fetchComision() {
  return request('/comision');
}
export async function fetchResumenGastos(fechaInicio = '', fechaFin = '') {
  const params = [];
  if (fechaInicio) params.push(`fecha_inicio=${fechaInicio}`);
  if (fechaFin) params.push(`fecha_fin=${fechaFin}`);
  const q = params.length ? `?${params.join('&')}` : '';
  return request(`/cuentas-gasto/resumen${q}`);
}
export async function fetchHistorial() {
  return request('/historial');
}
export async function fetchResumenMensual(mes = '') {
  const q = mes ? `?mes=${mes}` : '';
  return request(`/resumen-mensual${q}`);
}

// ---------- Cuentas de gasto ----------
export async function fetchCuentasGasto() {
  return request('/cuentas-gasto');
}
export async function createCuentaGasto(nombre) {
  return request('/cuentas-gasto', { method: 'POST', body: { nombre } });
}
export async function deleteCuentaGasto(id) {
  return request(`/cuentas-gasto/${id}`, { method: 'DELETE' });
}

// ---------- Deudores ----------
export async function fetchDeudores() {
  return request('/deudores');
}
export async function createDeudor(nombre) {
  return request('/deudores', { method: 'POST', body: { nombre } });
}
export async function deleteDeudor(id) {
  return request(`/deudores/${id}`, { method: 'DELETE' });
}
export async function fetchDeudoresSaldos() {
  return request('/deudores/saldos');
}
export async function fetchDeudorHistorial(nombre) {
  return request(`/deudores/${encodeURIComponent(nombre)}/historial`);
}
