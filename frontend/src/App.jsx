import { useState, useEffect, useMemo, useCallback, Fragment } from 'react';
import './App.css';
import { fetchCaja, saveCaja, closeCaja, fetchHistorial, fetchCuentasGasto, createCuentaGasto, deleteCuentaGasto, fetchDeudores, createDeudor, deleteDeudor, fetchDeudoresSaldos, fetchDeudorHistorial, crearNuevaCaja, fetchResumenGastos, eliminarCaja, fetchComision, fetchResumenMensual, getToken, clearToken, fetchMe, changeOwnPassword } from './api';
import Login from './Login';
import AdminPanel from './AdminPanel';

function CajaApp({ account, onLogout }) {
  const [fecha, setFecha] = useState(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  const [cajaData, setCajaData] = useState(null);
  const [initialDataStr, setInitialDataStr] = useState('');
  const [activeTab, setActiveTab] = useState('diario');
  const [historialList, setHistorialList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Shift/cajas state
  const [cajasList, setCajasList] = useState([]);
  const [activeCajaId, setActiveCajaId] = useState(null);
  const [showNewCajaModal, setShowNewCajaModal] = useState(false);
  const [newCajaNombre, setNewCajaNombre] = useState('');
  const [cajaToDelete, setCajaToDelete] = useState(null);

  // Expenses summary state
  const [resumenGastos, setResumenGastos] = useState([]);
  const [detallesGastos, setDetallesGastos] = useState([]);
  const [comisionData, setComisionData] = useState(null);
  const [fechaInicioResumen, setFechaInicioResumen] = useState('');
  const [fechaFinResumen, setFechaFinResumen] = useState('');
  const [expandedResumenCuenta, setExpandedResumenCuenta] = useState(null);

  // Monthly summary state
  const [mesResumen, setMesResumen] = useState(() => new Date().toISOString().slice(0, 7));
  const [mensualData, setMensualData] = useState(null);

  // Expense Accounts state
  const [cuentasGasto, setCuentasGasto] = useState([]);
  const [showCuentasModal, setShowCuentasModal] = useState(false);
  const [newCuentaNombre, setNewCuentaNombre] = useState('');

  // Debtors state
  const [deudores, setDeudores] = useState([]);
  const [deudoresSaldos, setDeudoresSaldos] = useState([]);
  const [newDeudorNombre, setNewDeudorNombre] = useState('');
  const [expandedDeudorNombre, setExpandedDeudorNombre] = useState(null);
  const [deudorHistory, setDeudorHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Mobile UX
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 768px)').matches);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState(() => {
    // On mobile, start with only Ingresos open
    if (window.matchMedia('(max-width: 768px)').matches) {
      return { ingresos: false, egresos: true, deudas: true };
    }
    return { ingresos: false, egresos: false, deudas: false };
  });

  // Listen for screen resize
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Drawer close with animation
  const closeDrawer = useCallback(() => {
    setDrawerClosing(true);
    setTimeout(() => {
      setDrawerOpen(false);
      setDrawerClosing(false);
    }, 200);
  }, []);

  // Check if there are local unsaved modifications
  const isDirty = useMemo(() => {
    if (!cajaData) return false;
    return JSON.stringify(cajaData) !== initialDataStr;
  }, [cajaData, initialDataStr]);

  // Day navigation helpers
  const goDay = useCallback((offset) => {
    const d = new Date(fecha + 'T12:00:00');
    d.setDate(d.getDate() + offset);
    const newDate = d.toISOString().slice(0, 10);
    if (isDirty) {
      setShowUnsavedWarning({ type: 'date', target: newDate });
    } else {
      setFecha(newDate);
    }
  }, [fecha, isDirty]);

  const toggleSection = useCallback((section) => {
    setCollapsedSections(prev => ({ ...prev, [section]: !prev[section] }));
  }, []);

  // Modals
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(null); // { type: 'date'|'tab'|'caja', target: string }

  // Load cash register for selected date
  const loadCaja = async (dateStr, selectedCajaId = null) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await fetchCaja(dateStr, selectedCajaId);
      setCajasList(data.cajas || []);
      setCajaData(data.activeCaja);
      setActiveCajaId(data.activeCaja?.id || null);
      setInitialDataStr(JSON.stringify(data.activeCaja));
      // Refresh commission after loading caja
      loadComision();
    } catch (err) {
      setError(err.message || 'Error al cargar la planilla diaria.');
    } finally {
      setLoading(false);
    }
  };

  // Load history list
  const loadHistorial = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchHistorial();
      setHistorialList(list);
    } catch (err) {
      setError(err.message || 'Error al cargar el historial.');
    } finally {
      setLoading(false);
    }
  };

  const loadCuentasGasto = async () => {
    try {
      const list = await fetchCuentasGasto();
      setCuentasGasto(list);
    } catch (err) {
      console.error('Error al cargar cuentas de gasto:', err);
    }
  };

  const loadDeudores = async () => {
    try {
      const list = await fetchDeudores();
      setDeudores(list);
    } catch (err) {
      console.error('Error al cargar deudores:', err);
    }
  };

  const loadDeudoresSaldos = async () => {
    setLoading(true);
    try {
      const list = await fetchDeudoresSaldos();
      setDeudoresSaldos(list);
    } catch (err) {
      setError(err.message || 'Error al cargar saldos de deudores.');
    } finally {
      setLoading(false);
    }
  };

  const loadResumenGastos = async () => {
    setLoading(true);
    try {
      const data = await fetchResumenGastos(fechaInicioResumen, fechaFinResumen);
      setResumenGastos(data.resumen || []);
      setDetallesGastos(data.detalles || []);
    } catch (err) {
      setError(err.message || 'Error al cargar el resumen de gastos.');
    } finally {
      setLoading(false);
    }
  };

  const loadComision = async () => {
    try {
      const data = await fetchComision();
      setComisionData(data);
    } catch (err) {
      console.error('Error loading commission:', err);
    }
  };

  const loadResumenMensual = async () => {
    setLoading(true);
    try {
      const data = await fetchResumenMensual(mesResumen);
      setMensualData(data);
    } catch (err) {
      setError(err.message || 'Error al cargar el resumen mensual.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCaja(fecha);
  }, [fecha]);

  useEffect(() => {
    loadCuentasGasto();
    loadDeudores();
    loadComision();
  }, []);

  useEffect(() => {
    if (activeTab === 'historial') {
      loadHistorial();
    } else if (activeTab === 'deudores') {
      loadDeudoresSaldos();
    } else if (activeTab === 'resumen') {
      loadResumenGastos();
    } else if (activeTab === 'mensual') {
      loadResumenMensual();
    }
  }, [activeTab, fechaInicioResumen, fechaFinResumen, mesResumen]);

  // Tab & Date Switching with dirty checking
  const handleTabChange = (tabName) => {
    if (isDirty) {
      setShowUnsavedWarning({ type: 'tab', target: tabName });
    } else {
      setActiveTab(tabName);
    }
  };

  const handleDateChange = (newDate) => {
    if (isDirty) {
      setShowUnsavedWarning({ type: 'date', target: newDate });
    } else {
      setFecha(newDate);
    }
  };

  const confirmUnsavedDiscard = () => {
    const { type, target } = showUnsavedWarning;
    setShowUnsavedWarning(null);
    if (type === 'date') {
      setFecha(target);
    } else if (type === 'tab') {
      setActiveTab(target);
    } else if (type === 'caja') {
      loadCaja(fecha, target);
    }
  };

  // Formatter for Currency
  const formatCurrency = (val) => {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      minimumFractionDigits: 2
    }).format(val || 0);
  };

  // Real-time calculations computed on current state
  const calculations = useMemo(() => {
    const empty = {
      totalVentas: 0, comisionVentas: 0,
      transferenciasRecibidas: 0, totalFiados: 0,
      totalCobros: 0, cobrosEfectivo: 0, cobrosTransferencia: 0,
      totalGastos: 0, gastosEfectivo: 0, gastosTransferencia: 0,
      totalRegalos: 0, totalPremios: 0, premiosEfectivo: 0, premiosTransferencia: 0, premiosMayorista: 0,
      ventasEfectivo: 0, ingresoEfectivo: 0, ingresoBanco: 0,
      salidaEfectivo: 0, salidaBanco: 0,
      totalIngresos: 0, totalEgresos: 0,
      efectivoTeorico: 0, bancoMovimiento: 0, diferencia: 0
    };
    if (!cajaData) return empty;

    const saldoInicial = Number(cajaData.saldo_inicial) || 0;
    const efectivoReal = Number(cajaData.efectivo_real) || 0;

    const totalVentas = (cajaData.ventas || []).reduce((sum, v) => sum + (Number(v.importe) || 0), 0);
    const comisionVentas = totalVentas * 0.1499;

    // "Transferencias" = clientes que pagan ventas por transferencia (ingreso al banco, parte de las ventas)
    const transferenciasRecibidas = (cajaData.transferencias || []).reduce((sum, t) => sum + (Number(t.importe) || 0), 0);

    const aux = cajaData.movimientos_auxiliares || [];
    const sumBy = (tipo, pred = () => true) => aux.filter(a => a.tipo === tipo && pred(a)).reduce((s, a) => s + (Number(a.importe) || 0), 0);

    const totalFiados = sumBy('DEUDA'); // ya está dentro de Ventas; no mueve la caja
    const totalCobros = sumBy('COBRO'); // cobro de deudas anteriores (plata nueva)
    const cobrosEfectivo = sumBy('COBRO', a => a.metodo_pago !== 'TRANSFERENCIA');
    const cobrosTransferencia = sumBy('COBRO', a => a.metodo_pago === 'TRANSFERENCIA');
    const totalRegalos = sumBy('REGALO');
    const totalPremios = sumBy('PREMIO');
    const premiosEfectivo = sumBy('PREMIO', a => !a.metodo_pago || a.metodo_pago === 'EFECTIVO');
    const premiosTransferencia = sumBy('PREMIO', a => a.metodo_pago === 'TRANSFERENCIA');
    const premiosMayorista = sumBy('PREMIO', a => a.metodo_pago === 'MAYORISTA');

    const gastos = cajaData.gastos || [];
    const totalGastos = gastos.reduce((s, g) => s + (Number(g.importe) || 0), 0);
    const gastosEfectivo = gastos.filter(g => (g.medio_pago || 'EFECTIVO') === 'EFECTIVO').reduce((s, g) => s + (Number(g.importe) || 0), 0);
    const gastosTransferencia = gastos.filter(g => g.medio_pago === 'TRANSFERENCIA').reduce((s, g) => s + (Number(g.importe) || 0), 0);

    // Lo que de las ventas entró realmente en efectivo
    const ventasEfectivo = totalVentas - transferenciasRecibidas - totalFiados;

    // Movimientos de EFECTIVO (caja física)
    const ingresoEfectivo = ventasEfectivo + cobrosEfectivo;
    const salidaEfectivo = gastosEfectivo + premiosEfectivo + totalRegalos;
    const efectivoTeorico = saldoInicial + ingresoEfectivo - salidaEfectivo;

    // Movimientos de BANCO / billetera
    const ingresoBanco = transferenciasRecibidas + cobrosTransferencia;
    const salidaBanco = gastosTransferencia + premiosTransferencia;
    const bancoMovimiento = ingresoBanco - salidaBanco;

    const totalIngresos = totalVentas + totalCobros; // bruto del día (info)
    const totalEgresos = totalGastos + totalRegalos; // costos reales (los premios no son costo propio)

    const diferencia = efectivoReal - efectivoTeorico;

    return {
      totalVentas, comisionVentas,
      transferenciasRecibidas, totalFiados,
      totalCobros, cobrosEfectivo, cobrosTransferencia,
      totalGastos, gastosEfectivo, gastosTransferencia,
      totalRegalos, totalPremios, premiosEfectivo, premiosTransferencia, premiosMayorista,
      ventasEfectivo, ingresoEfectivo, ingresoBanco, salidaEfectivo, salidaBanco,
      totalIngresos, totalEgresos,
      efectivoTeorico, bancoMovimiento, diferencia
    };
  }, [cajaData]);

  // Input Handlers
  const handleSaldoInicialChange = (e) => {
    const val = e.target.value === '' ? '' : parseFloat(e.target.value);
    setCajaData(prev => ({
      ...prev,
      saldo_inicial: val
    }));
  };

  const handleEfectivoRealChange = (e) => {
    const val = e.target.value === '' ? '' : parseFloat(e.target.value);
    setCajaData(prev => ({
      ...prev,
      efectivo_real: val
    }));
  };

  const handleVentaChange = (index, value) => {
    const val = value === '' ? '' : parseFloat(value);
    setCajaData(prev => {
      const updatedVentas = [...prev.ventas];
      updatedVentas[index] = { ...updatedVentas[index], importe: val };
      return { ...prev, ventas: updatedVentas };
    });
  };

  // Dynamic lists handlers (Auxiliares)
  const addAuxRow = (tipo) => {
    setCajaData(prev => ({
      ...prev,
      movimientos_auxiliares: [
        ...prev.movimientos_auxiliares,
        { tipo, nombre_apellido: tipo === 'PREMIO' ? null : '', importe: '', metodo_pago: (tipo === 'COBRO' || tipo === 'PREMIO') ? 'EFECTIVO' : null }
      ]
    }));
  };

  const removeAuxRow = (indexInFiltered, tipo) => {
    setCajaData(prev => {
      let matchIdx = -1;
      const updated = prev.movimientos_auxiliares.filter((item) => {
        if (item.tipo === tipo) {
          matchIdx++;
          return matchIdx !== indexInFiltered;
        }
        return true;
      });
      return { ...prev, movimientos_auxiliares: updated };
    });
  };

  const handleAuxChange = (indexInFiltered, tipo, field, val) => {
    setCajaData(prev => {
      let matchIdx = -1;
      const updated = prev.movimientos_auxiliares.map((item) => {
        if (item.tipo === tipo) {
          matchIdx++;
          if (matchIdx === indexInFiltered) {
            return {
              ...item,
              [field]: field === 'importe' ? (val === '' ? '' : parseFloat(val)) : val
            };
          }
        }
        return item;
      });
      return { ...prev, movimientos_auxiliares: updated };
    });
  };

  // Dynamic lists handlers (Gastos)
  const addGasto = () => {
    setCajaData(prev => ({
      ...prev,
      gastos: [...prev.gastos, { descripcion: '', importe: '', medio_pago: 'EFECTIVO' }]
    }));
  };

  const removeGasto = (index) => {
    setCajaData(prev => ({
      ...prev,
      gastos: prev.gastos.filter((_, idx) => idx !== index)
    }));
  };

  const handleGastoChange = (index, field, val) => {
    setCajaData(prev => {
      const updated = [...prev.gastos];
      updated[index] = {
        ...updated[index],
        [field]: field === 'importe' ? (val === '' ? '' : parseFloat(val)) : val
      };
      return { ...prev, gastos: updated };
    });
  };

  // Dynamic lists handlers (Transferencias)
  const addTransferencia = () => {
    setCajaData(prev => ({
      ...prev,
      transferencias: [...prev.transferencias, { concepto: '', importe: '' }]
    }));
  };

  const removeTransferencia = (index) => {
    setCajaData(prev => ({
      ...prev,
      transferencias: prev.transferencias.filter((_, idx) => idx !== index)
    }));
  };

  const handleTransferenciaChange = (index, field, val) => {
    setCajaData(prev => {
      const updated = [...prev.transferencias];
      updated[index] = {
        ...updated[index],
        [field]: field === 'importe' ? (val === '' ? '' : parseFloat(val)) : val
      };
      return { ...prev, transferencias: updated };
    });
  };

  // API triggers
  // Arma el cuerpo a guardar a partir del estado actual de la caja
  const buildPayload = (data) => ({
    saldo_inicial: Number(data.saldo_inicial) || 0,
    efectivo_real: Number(data.efectivo_real) || 0,
    ventas: data.ventas.map(v => ({ juego: v.juego, importe: Number(v.importe) || 0 })),
    transferencias: data.transferencias.map(t => ({ concepto: t.concepto, importe: Number(t.importe) || 0 })),
    gastos: data.gastos.map(g => ({ descripcion: g.descripcion, importe: Number(g.importe) || 0, medio_pago: g.medio_pago || 'EFECTIVO' })),
    movimientos_auxiliares: data.movimientos_auxiliares.map(aux => ({
      tipo: aux.tipo,
      nombre_apellido: aux.nombre_apellido || null,
      importe: Number(aux.importe) || 0,
      metodo_pago: aux.metodo_pago || 'EFECTIVO'
    }))
  });

  // Guardado automático al salir de un campo (cada monto queda guardado solo)
  const autoSaveOnBlur = async (e) => {
    const el = e.target;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'SELECT')) return;
    if (isClosed || !activeCajaId || !cajaData) return;
    // Solo guardar si algo cambió desde el último guardado
    if (JSON.stringify(cajaData) === initialDataStr) return;
    const snapshot = JSON.stringify(cajaData);
    try {
      await saveCaja(activeCajaId, buildPayload(cajaData));
      setInitialDataStr(snapshot);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1300);
      el.classList.add('saved-ok');
      setTimeout(() => el.classList.remove('saved-ok'), 1600);
      loadComision();
    } catch (err) {
      setError(err.message || 'No se pudo guardar el monto.');
    }
  };

  // Guardado automático de respaldo: persiste CUALQUIER cambio (incluido agregar/borrar filas)
  // ~1 segundo después de que dejás de tocar. Así no hace falta apretar "Guardar".
  useEffect(() => {
    if (!cajaData || cajaData.cerrado === 1 || !activeCajaId) return;
    const snap = JSON.stringify(cajaData);
    if (snap === initialDataStr) return;
    const t = setTimeout(async () => {
      try {
        await saveCaja(activeCajaId, buildPayload(cajaData));
        setInitialDataStr(snap);
        setSavedToast(true);
        setTimeout(() => setSavedToast(false), 1300);
        loadComision();
      } catch (err) {
        setError(err.message || 'No se pudo guardar.');
      }
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cajaData, initialDataStr, activeCajaId]);

  const handleSave = async () => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await saveCaja(activeCajaId, buildPayload(cajaData));
      setSuccess('Planilla de caja guardada con éxito.');
      await loadCaja(fecha, activeCajaId);
    } catch (err) {
      setError(err.message || 'Error al guardar los cambios.');
    } finally {
      setLoading(false);
    }
  };

  const handleCloseCaja = async () => {
    setShowCloseModal(false);
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await saveCaja(activeCajaId, buildPayload(cajaData));
      await closeCaja(activeCajaId);
      setSuccess('La caja ha sido cerrada y bloqueada correctamente.');
      await loadCaja(fecha, activeCajaId);
    } catch (err) {
      setError(err.message || 'Error al cerrar la caja diaria.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNewCaja = async () => {
    if (!newCajaNombre.trim()) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await crearNuevaCaja(fecha, newCajaNombre.trim());
      setSuccess('Nuevo turno de caja creado con éxito.');
      setShowNewCajaModal(false);
      await loadCaja(fecha, res.id);
    } catch (err) {
      setError(err.message || 'Error al crear el nuevo turno.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCaja = async () => {
    if (!cajaToDelete) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    const idToDelete = cajaToDelete.id;
    setCajaToDelete(null);
    try {
      await eliminarCaja(idToDelete);
      setSuccess('La caja ha sido eliminada con éxito.');

      if (activeTab === 'historial') {
        // Solo refrescar el historial, NO llamar loadCaja
        // (loadCaja re-crea la caja automáticamente si no existe para esa fecha)
        if (idToDelete === activeCajaId) {
          setCajaData(null);
          setActiveCajaId(null);
        }
        await loadHistorial();
      } else {
        // En tab diario, recargar la fecha actual (puede auto-crear si no hay)
        const today = new Date();
        const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
        await loadCaja(todayStr, null);
      }
    } catch (err) {
      setError(err.message || 'Error al eliminar la caja.');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async () => {
    const actual = prompt('Ingresá tu contraseña actual:');
    if (actual === null) return;
    const nueva = prompt('Nueva contraseña (mínimo 6 caracteres):');
    if (nueva === null) return;
    if (nueva.length < 6) {
      alert('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    const repetir = prompt('Repetí la nueva contraseña:');
    if (repetir === null) return;
    if (nueva !== repetir) {
      alert('Las contraseñas no coinciden.');
      return;
    }
    try {
      await changeOwnPassword(actual, nueva);
      alert('Contraseña actualizada correctamente.');
    } catch (err) {
      alert(err.message || 'No se pudo cambiar la contraseña.');
    }
  };

  const isClosed = cajaData?.cerrado === 1;

  // Filtered lists for auxiliary columns
  const cobrosList = useMemo(() => cajaData?.movimientos_auxiliares?.filter(a => a.tipo === 'COBRO') || [], [cajaData]);
  const deudasList = useMemo(() => cajaData?.movimientos_auxiliares?.filter(a => a.tipo === 'DEUDA') || [], [cajaData]);
  const regalosList = useMemo(() => cajaData?.movimientos_auxiliares?.filter(a => a.tipo === 'REGALO') || [], [cajaData]);
  const premiosList = useMemo(() => cajaData?.movimientos_auxiliares?.filter(a => a.tipo === 'PREMIO') || [], [cajaData]);

  // ====================================================================
  // DIAGNÓSTICO INTELIGENTE: cuando la caja no cuadra, analizar los datos
  // reales para generar sugerencias contextuales y accionables.
  // ====================================================================
  const diagnosticoCaja = useMemo(() => {
    const diff = calculations.diferencia;       // positivo = sobra, negativo = falta
    const absDiff = Math.abs(diff);
    if (!cajaData || absDiff < 0.005) return { pistas: [], sugerencias: [] };

    const falta = diff < 0;   // falta efectivo en caja
    const sobra = diff > 0;   // sobra efectivo en caja
    const cerca = (n) => Math.abs((Number(n) || 0) - absDiff) < 0.005;
    const cercaMitad = (n) => Math.abs((Number(n) || 0) - absDiff / 2) < 0.005;

    const pistas = [];       // movimientos que coinciden con el monto exacto
    const sugerencias = [];  // consejos contextuales ordenados por probabilidad

    const gastos = cajaData.gastos || [];
    const ventas = cajaData.ventas || [];
    const transferencias = cajaData.transferencias || [];
    const auxiliares = cajaData.movimientos_auxiliares || [];
    const cobros = auxiliares.filter(a => a.tipo === 'COBRO');
    const deudas = auxiliares.filter(a => a.tipo === 'DEUDA');
    const premios = auxiliares.filter(a => a.tipo === 'PREMIO');
    const regalos = auxiliares.filter(a => a.tipo === 'REGALO');

    // --- 1. Coincidencia exacta de monto (muy probable) ---
    const nombreTipo = { COBRO: 'Cobro de fiado', DEUDA: 'Fiado', PREMIO: 'Premio', REGALO: 'Regalo/Vale' };
    ventas.forEach(v => { if (cerca(v.importe)) pistas.push(`Venta "${v.juego}" de ${formatCurrency(v.importe)}`); });
    gastos.forEach(g => { if (cerca(g.importe)) pistas.push(`Gasto "${g.descripcion || 'sin nombre'}" de ${formatCurrency(g.importe)}`); });
    transferencias.forEach(t => { if (cerca(t.importe)) pistas.push(`Pago por transferencia "${t.concepto || ''}" de ${formatCurrency(t.importe)}`); });
    auxiliares.forEach(a => { if (cerca(a.importe)) pistas.push(`${nombreTipo[a.tipo] || a.tipo} de ${formatCurrency(a.importe)}${a.nombre_apellido ? ` (${a.nombre_apellido})` : ''}`); });

    // --- 2. FALTA efectivo: causas más comunes ---
    if (falta) {
      // 2a. ¿Alguna venta fue pagada con transferencia pero NO se registró como tal?
      if (transferencias.length === 0 && calculations.totalVentas > 0) {
        sugerencias.push({
          icono: '🏦',
          texto: 'No registraste ningún pago por transferencia. ¿Algún cliente te pagó por transferencia o MercadoPago? Si es así, agregalo en "Pagos recibidos por transferencia" — eso explica por qué falta efectivo.',
          prioridad: 1
        });
      }

      // 2b. Buscar transferencias que coinciden con la diferencia
      const transfMatch = transferencias.filter(t => !cerca(t.importe));
      if (transferencias.length > 0) {
        sugerencias.push({
          icono: '🔄',
          texto: `Tenés ${formatCurrency(calculations.transferenciasRecibidas)} en pagos por transferencia. Fijate si alguna venta que te pagaron por transferencia no la registraste ahí, o si hay un monto incorrecto.`,
          prioridad: 2
        });
      }

      // 2c. ¿Hay gastos en efectivo que en realidad se pagaron por transferencia?
      const gastosEfectivo = gastos.filter(g => (g.medio_pago || 'EFECTIVO') === 'EFECTIVO');
      if (gastosEfectivo.length > 0) {
        const gastosQueCoinciden = gastosEfectivo.filter(g => cerca(g.importe));
        if (gastosQueCoinciden.length > 0) {
          sugerencias.push({
            icono: '💳',
            texto: `El gasto "${gastosQueCoinciden[0].descripcion}" de ${formatCurrency(gastosQueCoinciden[0].importe)} está marcado como EFECTIVO. ¿Lo pagaste por transferencia? Si es así, cambiá la forma de pago a "🏦 Transferencia".`,
            prioridad: 1
          });
        } else if (gastosEfectivo.length > 0) {
          sugerencias.push({
            icono: '💳',
            texto: `Tenés ${gastosEfectivo.length} gasto(s) marcados como efectivo. Revisá si alguno lo pagaste por transferencia — eso haría que la caja cuadre.`,
            prioridad: 3
          });
        }
      }

      // 2d. ¿Hay premios en efectivo que en realidad pagó el mayorista o se pagaron por transferencia?
      const premiosEfectivo = premios.filter(p => !p.metodo_pago || p.metodo_pago === 'EFECTIVO');
      if (premiosEfectivo.length > 0) {
        const premioQueCoincide = premiosEfectivo.find(p => cerca(p.importe));
        if (premioQueCoincide) {
          sugerencias.push({
            icono: '🎰',
            texto: `El premio de ${formatCurrency(premioQueCoincide.importe)}${premioQueCoincide.nombre_apellido ? ` (${premioQueCoincide.nombre_apellido})` : ''} está como "Efectivo". ¿Lo pagó el mayorista o se hizo por transferencia? Si es así, cambiá la forma de pago.`,
            prioridad: 1
          });
        } else {
          sugerencias.push({
            icono: '🎰',
            texto: `Tenés ${premiosEfectivo.length} premio(s) marcados como efectivo (${formatCurrency(calculations.premiosEfectivo)}). Si alguno lo pagó el mayorista o fue por transferencia, cambiá su forma de pago.`,
            prioridad: 3
          });
        }
      }

      // 2e. ¿Hay un fiado no registrado? (vendiste pero no te pagaron)
      if (deudas.length === 0 && absDiff < calculations.totalVentas) {
        sugerencias.push({
          icono: '📝',
          texto: `¿Algún cliente se llevó mercadería y quedó debiendo? Si es así, registrá un "Fiado" en la sección de deudas por ${formatCurrency(absDiff)}.`,
          prioridad: 4
        });
      }

      // 2f. ¿Se olvidó de cargar un cobro de fiado anterior que trajo efectivo? NO — eso haría que sobre, no que falte.
      // 2g. ¿Se le dio un regalo/vale que no registró?
      sugerencias.push({
        icono: '🎁',
        texto: `¿Le diste un vale o regalo a alguien que no registraste? Eso saca plata de la caja sin que quede anotado.`,
        prioridad: 5
      });
    }

    // --- 3. SOBRA efectivo: causas más comunes ---
    if (sobra) {
      // 3a. ¿Hay un cobro de fiado que no se registró?
      sugerencias.push({
        icono: '💵',
        texto: `¿Algún cliente te pagó una deuda anterior que no registraste? Si es así, agregalo como "Cobro de fiado" — eso explica la plata de más.`,
        prioridad: 1
      });

      // 3b. ¿Hay transferencias registradas que en realidad fueron en efectivo?
      if (transferencias.length > 0) {
        const transfQueCoincide = transferencias.find(t => cerca(t.importe));
        if (transfQueCoincide) {
          sugerencias.push({
            icono: '🔄',
            texto: `Registraste un pago por transferencia de ${formatCurrency(transfQueCoincide.importe)} (${transfQueCoincide.concepto || 'sin concepto'}). ¿Ese cliente en realidad te pagó en efectivo? Si es así, eliminá esa transferencia.`,
            prioridad: 1
          });
        } else {
          sugerencias.push({
            icono: '🔄',
            texto: `Tenés ${formatCurrency(calculations.transferenciasRecibidas)} en pagos por transferencia. ¿Alguno en realidad fue en efectivo? Si es así, eliminalo de ahí.`,
            prioridad: 3
          });
        }
      }

      // 3c. ¿Hay gastos por transferencia que en realidad se pagaron en efectivo?
      const gastosTransf = gastos.filter(g => g.medio_pago === 'TRANSFERENCIA');
      if (gastosTransf.length > 0) {
        const gastoQueCoincide = gastosTransf.find(g => cerca(g.importe));
        if (gastoQueCoincide) {
          sugerencias.push({
            icono: '💳',
            texto: `El gasto "${gastoQueCoincide.descripcion}" de ${formatCurrency(gastoQueCoincide.importe)} está como "Transferencia". ¿Lo pagaste en efectivo? Cambiá la forma de pago a "💵 Efectivo".`,
            prioridad: 1
          });
        }
      }

      // 3d. ¿Falta registrar un fiado?
      if (deudas.length > 0) {
        sugerencias.push({
          icono: '📋',
          texto: `Tenés ${deudas.length} fiado(s) registrados. ¿Alguno de esos clientes ya te pagó? Pasalo como "Cobro de fiado".`,
          prioridad: 3
        });
      }

      // 3e. ¿La venta es más baja de lo que debería?
      sugerencias.push({
        icono: '📊',
        texto: `¿Puede ser que el monto de ventas sea más bajo que lo real? Si vendiste más de lo que anotaste, la caja va a tener más plata de la esperada.`,
        prioridad: 5
      });

      // 3f. ¿Hay premios por transferencia que en realidad pagaste en efectivo?
      const premiosTransf = premios.filter(p => p.metodo_pago === 'TRANSFERENCIA');
      if (premiosTransf.length > 0) {
        const premioQueCoincide = premiosTransf.find(p => cerca(p.importe));
        if (premioQueCoincide) {
          sugerencias.push({
            icono: '🎰',
            texto: `El premio de ${formatCurrency(premioQueCoincide.importe)} está como "Transferencia". ¿Lo pagaste en efectivo? Cambiá la forma de pago.`,
            prioridad: 1
          });
        }
      }
    }

    // --- 4. Sugerencias generales (aplican siempre) ---
    // 4a. Saldo inicial
    if (cajaData.has_prev) {
      // El saldo se hereda automáticamente, pero ¿la caja anterior está bien?
      sugerencias.push({
        icono: '⏪',
        texto: `El saldo inicial (${formatCurrency(cajaData.saldo_inicial)}) viene de la caja anterior. Si la caja anterior tenía diferencia, este error se arrastra. Revisá que la caja anterior esté bien cerrada.`,
        prioridad: 6
      });
    } else if (Number(cajaData.saldo_inicial) === 0) {
      sugerencias.push({
        icono: '⚠️',
        texto: `El saldo inicial es $0. ¿Empezaste el día sin efectivo en caja? Si no es así, cargá el monto con el que arrancaste.`,
        prioridad: 2
      });
    }

    // 4b. ¿Hay cobros por transferencia que deberían ser en efectivo (o viceversa)?
    if (cobros.length > 0) {
      const cobrosEfectivo = cobros.filter(c => c.metodo_pago !== 'TRANSFERENCIA');
      const cobrosTransf = cobros.filter(c => c.metodo_pago === 'TRANSFERENCIA');
      if (falta && cobrosEfectivo.length > 0) {
        const cobroQueCoincide = cobrosEfectivo.find(c => cerca(c.importe));
        if (cobroQueCoincide) {
          sugerencias.push({
            icono: '🔀',
            texto: `El cobro de ${cobroQueCoincide.nombre_apellido || 'un deudor'} (${formatCurrency(cobroQueCoincide.importe)}) está como efectivo. ¿Te pagó por transferencia? Cambiá la forma de pago.`,
            prioridad: 1
          });
        }
      }
      if (sobra && cobrosTransf.length > 0) {
        const cobroQueCoincide = cobrosTransf.find(c => cerca(c.importe));
        if (cobroQueCoincide) {
          sugerencias.push({
            icono: '🔀',
            texto: `El cobro de ${cobroQueCoincide.nombre_apellido || 'un deudor'} (${formatCurrency(cobroQueCoincide.importe)}) está como transferencia. ¿Te pagó en efectivo? Cambiá la forma de pago.`,
            prioridad: 1
          });
        }
      }
    }

    // 4c. Reconteo
    sugerencias.push({
      icono: '🔢',
      texto: `Volvé a contar los billetes y monedas. A veces se pegan dos billetes o se olvida un sobre aparte.`,
      prioridad: 7
    });

    // Ordenar sugerencias por prioridad (menor número = más probable)
    sugerencias.sort((a, b) => a.prioridad - b.prioridad);

    return { pistas, sugerencias };
  }, [cajaData, calculations]);

  return (
    <div className="app-container">
      {savedToast && (
        <div className="saved-toast">✓ Guardado</div>
      )}
      {/* Header */}
      <header className="app-header">
        <div className="mobile-header-row">
          <div className="brand-section">
            <h1>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--primary)' }}>
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
              Loterías Caja
            </h1>
            <span className="brand-tag">CONTROL INTERNO v1.0</span>
          </div>

          {cajaData && activeTab === 'diario' && (
            <span className={`status-badge ${isClosed ? 'closed' : 'open'}`}>
              <span className="pulse-dot" style={{ width: 8, height: 8, borderRadius: '50%', background: isClosed ? 'var(--error)' : 'var(--success)' }}></span>
              {isClosed ? 'Cerrada' : 'Abierta'}
            </span>
          )}

          <button className="hamburger-btn" onClick={() => setDrawerOpen(true)} aria-label="Menú">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          <div className="account-bar">
            <span className="account-name" title={account?.email}>{account?.nombre || account?.email}</span>
            <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 13 }} onClick={handleChangePassword}>Cambiar clave</button>
            <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 13 }} onClick={onLogout}>Salir</button>
          </div>
        </div>

        <div className="mobile-date-nav">
          <button className="day-arrow-btn" onClick={() => goDay(-1)} aria-label="Día anterior">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <div className="date-picker-wrapper">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <input type="date" className="date-input" value={fecha} onChange={(e) => handleDateChange(e.target.value)} />
          </div>
          <button className="day-arrow-btn" onClick={() => goDay(1)} aria-label="Día siguiente">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
        </div>

        {activeTab === 'diario' && cajasList.length > 0 && (
          <div className="mobile-controls-row shift-selector-wrapper" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <select
              className="cell-input"
              style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: '38px', borderRadius: 'var(--radius-sm)', fontSize: '14px', fontWeight: 600, minWidth: '130px', color: 'var(--text-primary)', padding: '0 8px' }}
              value={activeCajaId || ''}
              onChange={(e) => {
                if (isDirty) { setShowUnsavedWarning({ type: 'caja', target: e.target.value }); }
                else { loadCaja(fecha, e.target.value); }
              }}
            >
              {cajasList.map(c => (<option key={c.id} value={c.id}>{c.nombre} {c.cerrado ? '🔒' : ''}</option>))}
            </select>
            <button className="btn btn-secondary" style={{ padding: '6px 12px', height: '38px', fontSize: '13px', fontWeight: 600 }} onClick={() => { setNewCajaNombre(''); setShowNewCajaModal(true); }}>
              + Nuevo Turno
            </button>
          </div>
        )}
      </header>

      {/* Desktop Tabs */}
      <div className="tabs-bar">
        <button className={`tab-btn ${activeTab === 'diario' ? 'active' : ''}`} onClick={() => handleTabChange('diario')}>Control Diario</button>
        <button className={`tab-btn ${activeTab === 'deudores' ? 'active' : ''}`} onClick={() => handleTabChange('deudores')}>Cuentas Corrientes</button>
        <button className={`tab-btn ${activeTab === 'resumen' ? 'active' : ''}`} onClick={() => handleTabChange('resumen')}>Resumen de Cuentas</button>
        <button className={`tab-btn ${activeTab === 'mensual' ? 'active' : ''}`} onClick={() => handleTabChange('mensual')}>Balance Mensual</button>
        <button className={`tab-btn ${activeTab === 'historial' ? 'active' : ''}`} onClick={() => handleTabChange('historial')}>Historial de Cajas</button>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="bottom-nav">
        <button className={`bottom-nav-item ${activeTab === 'diario' ? 'active' : ''}`} onClick={() => handleTabChange('diario')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="18" rx="2" /><line x1="2" y1="9" x2="22" y2="9" /><line x1="8" y1="3" x2="8" y2="9" /></svg>
          Caja
        </button>
        <button className={`bottom-nav-item ${activeTab === 'deudores' ? 'active' : ''}`} onClick={() => handleTabChange('deudores')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          Deudores
        </button>
        <button className={`bottom-nav-item ${activeTab === 'resumen' ? 'active' : ''}`} onClick={() => handleTabChange('resumen')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-5" /><path d="M18 12a2 2 0 0 0 0 4h4v-4Z" /></svg>
          Gastos
        </button>
        <button className={`bottom-nav-item ${activeTab === 'mensual' ? 'active' : ''}`} onClick={() => handleTabChange('mensual')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
          Balance
        </button>
        <button className={`bottom-nav-item ${activeTab === 'historial' ? 'active' : ''}`} onClick={() => handleTabChange('historial')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
          Historial
        </button>
      </nav>

      {/* Mobile Drawer (user menu) */}
      {drawerOpen && (
        <>
          <div className={`drawer-overlay ${drawerClosing ? '' : 'open'}`} onClick={closeDrawer} />
          <div className={`drawer-panel ${drawerClosing ? 'closing' : ''}`}>
            <div className="drawer-header">
              <div className="drawer-user-info">
                <span className="drawer-user-name">{account?.nombre || 'Usuario'}</span>
                <span className="drawer-user-email">{account?.email}</span>
              </div>
              <button className="drawer-close-btn" onClick={closeDrawer}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="drawer-menu">
              <button className="drawer-menu-item" onClick={() => { closeDrawer(); handleChangePassword(); }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                Cambiar contraseña
              </button>
              <button className="drawer-menu-item danger" onClick={() => { closeDrawer(); onLogout(); }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
                Cerrar sesión
              </button>
            </div>
          </div>
        </>
      )}

      {/* FAB: Floating save button (mobile only, when dirty) */}
      {isDirty && !isClosed && activeTab === 'diario' && (
        <button className="fab-save" onClick={handleSave} disabled={loading} aria-label="Guardar">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
            <polyline points="17 21 17 13 7 13 7 21" />
            <polyline points="7 3 7 8 15 8" />
          </svg>
        </button>
      )}

      {/* Main Alert Banner */}
      {error && (
        <div className="feedback-message error">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          {error}
        </div>
      )}
      {success && (
        <div className="feedback-message success">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
          {success}
        </div>
      )}

      {/* Tab Panels */}
      {loading && !cajaData && (
        <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <p>Cargando información...</p>
        </div>
      )}

      {cajaData && activeTab === 'diario' && (
        <div className="animate-fade-in">
          {/* Barra de resultado siempre visible */}
          <div className="result-bar">
            <div className="result-item">
              <span className="result-label">Debería haber</span>
              <span className="result-value">{formatCurrency(calculations.efectivoTeorico)}</span>
            </div>
            <div className="result-divider" />
            <div className="result-item">
              <span className="result-label">Contaste</span>
              <span className="result-value">{formatCurrency(Number(cajaData.efectivo_real) || 0)}</span>
            </div>
            <div className="result-divider" />
            <div className="result-item">
              <span className="result-label">{Math.abs(calculations.diferencia) < 0.005 ? 'Caja justa' : calculations.diferencia > 0 ? 'Sobra' : 'Falta'}</span>
              <span className={`result-value ${Math.abs(calculations.diferencia) < 0.005 ? 'ok' : 'bad'}`}>
                {Math.abs(calculations.diferencia) < 0.005 ? '✓' : formatCurrency(Math.abs(calculations.diferencia))}
              </span>
            </div>
          </div>

          {/* Ayuda inteligente: diagnóstico contextual cuando la caja no cuadra */}
          {Number(cajaData.efectivo_real) > 0 && Math.abs(calculations.diferencia) >= 0.005 && (
            <div className="caja-error-ayuda">
              <div className="caja-error-titulo">
                🔎 La caja no cuadra: {calculations.diferencia > 0 ? 'sobran' : 'faltan'} <b>{formatCurrency(Math.abs(calculations.diferencia))}</b>
              </div>
              {diagnosticoCaja.pistas.length > 0 && (
                <div className="caja-error-pistas">
                  <b>🎯 Coincidencia exacta de monto:</b> hay {diagnosticoCaja.pistas.length === 1 ? 'un movimiento' : 'movimientos'} por exactamente ese monto. Fijate si está bien cargado (el importe o la forma de pago):
                  <ul>
                    {diagnosticoCaja.pistas.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </div>
              )}
              {diagnosticoCaja.sugerencias.length > 0 && (
                <div className="caja-error-sugerencias">
                  <b>💡 Revisá estos posibles errores:</b>
                  <ul className="sugerencias-list">
                    {diagnosticoCaja.sugerencias.map((s, i) => (
                      <li key={i} className={`sugerencia-item ${s.prioridad <= 2 ? 'alta' : s.prioridad <= 4 ? 'media' : 'baja'}`}>
                        <span className="sugerencia-icono">{s.icono}</span>
                        <span className="sugerencia-texto">{s.texto}</span>
                        {s.prioridad <= 2 && <span className="sugerencia-badge">Probable</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* KPI Dashboard */}
          <section className="summary-grid mobile-scroll" style={{ marginBottom: 24 }}>
            <div className="kpi-card highlight-primary">
              <span className="kpi-title">Saldo Inicial (efectivo)</span>
              <span className="kpi-value">{formatCurrency(cajaData.saldo_inicial)}</span>
            </div>
            <div className="kpi-card highlight-success">
              <span className="kpi-title">💵 Debería haber (efectivo)</span>
              <span className="kpi-value">{formatCurrency(calculations.efectivoTeorico)}</span>
            </div>
            <div className="kpi-card highlight-primary">
              <span className="kpi-title">🏦 Banco / billetera (día)</span>
              <span className="kpi-value">{calculations.bancoMovimiento > 0 ? '+' : ''}{formatCurrency(calculations.bancoMovimiento)}</span>
            </div>
            <div className="kpi-card" style={{ borderLeft: '4px solid var(--warning)' }}>
              <span className="kpi-title">Comisión Est. (14,99%)</span>
              <span className="kpi-value">{formatCurrency(calculations.comisionVentas)}</span>
            </div>
            <div className={`kpi-card discrepancy-card ${calculations.diferencia === 0 ? 'balanced' : 'unbalanced'}`}>
              <span className="kpi-title">Diferencia de Caja</span>
              <span className="kpi-value">
                {calculations.diferencia > 0 ? '+' : ''}
                {formatCurrency(calculations.diferencia)}
              </span>
            </div>
          </section>

          {/* Commission Info Banner */}
          {comisionData && (
            <div className="comision-banner" style={{
              marginBottom: 24,
              padding: '16px 24px',
              background: 'linear-gradient(135deg, rgba(255,193,7,0.08), rgba(255,152,0,0.06))',
              border: '1px solid rgba(255,193,7,0.25)',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              alignItems: 'center',
              gap: 32,
              flexWrap: 'wrap'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 20 }}>💰</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Comisión 14.99%</span>
              </div>
              <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 500 }}>Hoy</span>
                  <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--warning)' }}>{formatCurrency(calculations.comisionVentas)}</span>
                </div>
                <div style={{ width: 1, background: 'rgba(255,193,7,0.3)', alignSelf: 'stretch' }} />
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 500 }}>Acumulada (Todas las cajas)</span>
                  <span style={{ fontSize: 18, fontWeight: 700, color: '#ff9800' }}>{formatCurrency(comisionData.comision_acumulada)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Hojas de la caja */}
          <div className="diario-sheets" onBlur={autoSaveOnBlur}>

            {/* Datos iniciales */}
            <div>
              <h3 className="panel-section-title">Datos Iniciales</h3>
              <div className="data-table-wrapper" style={{ background: 'rgba(255,255,255,0.01)', padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>Saldo Inicial en Caja ($):</label>
                    <input type="number" step="any" inputMode="decimal" className="cell-input number" style={{ maxWidth: 180, background: 'var(--bg-input)', border: '1px solid var(--border-color)' }} value={cajaData.saldo_inicial} onChange={handleSaldoInicialChange} disabled={isClosed || cajaData.has_prev} />
                  </div>
                  {cajaData.has_prev && (
                    <span style={{ fontSize: 11, color: 'var(--success)', fontWeight: 500, alignSelf: 'flex-end' }}>Saldo heredado automáticamente de la caja anterior</span>
                  )}
                </div>
              </div>
            </div>

            {/* ===================== 🟢 INGRESOS ===================== */}
            <section className="bloque bloque-ingresos">
              <h3 className="bloque-title ingresos accordion-toggle" onClick={() => toggleSection('ingresos')}>
                <span>🟢 Ingresos · entra plata{collapsedSections.ingresos && <span className="accordion-badge" style={{ background: 'var(--success-glow)', color: 'var(--success)' }}>{formatCurrency(calculations.ingresoEfectivo + calculations.ingresoBanco)}</span>}</span>
                <svg className={`accordion-chevron ${collapsedSections.ingresos ? '' : 'open'}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9" /></svg>
              </h3>
              <div className={`accordion-body ${collapsedSections.ingresos ? 'collapsed' : 'expanded'}`} style={{ maxHeight: collapsedSections.ingresos ? 0 : '5000px' }}>
              <div className="panel-grid">
                {/* Ventas */}
                <div>
                  <h4 className="sub-title">Ventas del día</h4>
                  <div className="data-table-wrapper">
                    <table className="data-table">
                      <thead>
                        <tr><th>Juego / Concepto</th><th style={{ textAlign: 'right', paddingRight: 24 }}>Importe ($)</th></tr>
                      </thead>
                      <tbody>
                        {cajaData.ventas?.map((v, idx) => (
                          <tr key={v.id || idx}>
                            <td style={{ fontWeight: 500 }}>{v.juego}</td>
                            <td><input type="number" step="any" className="cell-input number" value={v.importe} onChange={(e) => handleVentaChange(idx, e.target.value)} disabled={isClosed} placeholder="0.00" /></td>
                          </tr>
                        ))}
                        <tr style={{ borderTop: '2px solid var(--border-color)', background: 'rgba(255,255,255,0.02)' }}>
                          <td className="row-total-label" style={{ padding: '12px' }}>Total Ventas (bruto)</td>
                          <td className="row-total-value" style={{ padding: '12px', fontSize: 16 }}>{formatCurrency(calculations.totalVentas)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Pagos por transferencia + Cobros de fiados */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div>
                    <div className="panel-section-title" style={{ borderColor: 'rgba(16,185,129,0.3)' }}>
                      <span>Pagos recibidos por transferencia 🏦</span>
                      {!isClosed && <button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={addTransferencia}>+ Agregar</button>}
                    </div>
                    <p className="hint">Clientes que te pagaron por transferencia o billetera (entra al banco, no a la caja).</p>
                    <div className="data-table-wrapper">
                      <table className="data-table">
                        <thead>
                          <tr><th>De quién / concepto</th><th style={{ textAlign: 'right', width: 140 }}>Importe ($)</th>{!isClosed && <th style={{ width: 40 }}></th>}</tr>
                        </thead>
                        <tbody>
                          {cajaData.transferencias?.map((t, idx) => (
                            <tr key={idx}>
                              <td><input type="text" className="cell-input" value={t.concepto} onChange={(e) => handleTransferenciaChange(idx, 'concepto', e.target.value)} disabled={isClosed} placeholder="Ej: Mercadopago, cliente" /></td>
                              <td><input type="number" step="any" className="cell-input number" value={t.importe} onChange={(e) => handleTransferenciaChange(idx, 'importe', e.target.value)} disabled={isClosed} placeholder="0.00" /></td>
                              {!isClosed && (<td><button className="btn-icon-only" onClick={() => removeTransferencia(idx)} title="Eliminar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg></button></td>)}
                            </tr>
                          ))}
                          {cajaData.transferencias?.length === 0 && (<tr><td colSpan={isClosed ? 2 : 3} style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: 12 }}>Sin pagos por transferencia</td></tr>)}
                          <tr style={{ borderTop: '2px solid var(--border-color)', background: 'rgba(255,255,255,0.02)' }}>
                            <td className="row-total-label" style={{ padding: '12px' }}>Total por transferencia</td>
                            <td className="row-total-value" style={{ padding: '12px', fontSize: 16 }} colSpan={isClosed ? 1 : 2}>{formatCurrency(calculations.transferenciasRecibidas)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="aux-column" style={{ background: 'rgba(16,185,129,0.04)' }}>
                    <div className="aux-header">
                      <span className="aux-title" style={{ color: 'var(--success)' }}>Cobros de fiados</span>
                      <span className="aux-total">{formatCurrency(calculations.totalCobros)}</span>
                    </div>
                    <p className="hint">Cuando un cliente te paga una deuda anterior (en efectivo o transferencia).</p>
                    <div className="aux-row-list">
                      {cobrosList.map((c, idx) => (
                        <div key={idx} className="aux-row-item">
                          <select className="cell-input" style={{ fontSize: 13, background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: '34px', borderRadius: 'var(--radius-sm)' }} value={c.nombre_apellido || ''} onChange={(e) => handleAuxChange(idx, 'COBRO', 'nombre_apellido', e.target.value)} disabled={isClosed}>
                            <option value="">-- Deudor --</option>
                            {deudores.map(deb => (<option key={deb.id} value={deb.nombre}>{deb.nombre}</option>))}
                          </select>
                          <select className="cell-input" style={{ maxWidth: 85, fontSize: 12, background: 'var(--bg-input)', border: '1px solid var(--border-color)', padding: '2px 4px', height: '34px', borderRadius: 'var(--radius-sm)' }} value={c.metodo_pago || 'EFECTIVO'} onChange={(e) => handleAuxChange(idx, 'COBRO', 'metodo_pago', e.target.value)} disabled={isClosed}>
                            <option value="EFECTIVO">💵 Efect.</option>
                            <option value="TRANSFERENCIA">🏦 Transf.</option>
                          </select>
                          <input type="number" step="any" className="cell-input number" style={{ maxWidth: 90, fontSize: 13 }} value={c.importe} onChange={(e) => handleAuxChange(idx, 'COBRO', 'importe', e.target.value)} disabled={isClosed} placeholder="0.00" />
                          {!isClosed && (<button className="btn-icon-only" style={{ padding: 2 }} onClick={() => removeAuxRow(idx, 'COBRO')}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="5" y1="12" x2="19" y2="12" /></svg></button>)}
                        </div>
                      ))}
                      {cobrosList.length === 0 && (<div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13, fontStyle: 'italic', padding: 8 }}>Sin cobros registrados</div>)}
                    </div>
                    {!isClosed && (<button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 12, marginTop: 4 }} onClick={() => addAuxRow('COBRO')}>+ Agregar Cobro</button>)}
                  </div>
                </div>
              </div>

              <div className="bloque-resumen ingresos">
                <span>💵 Entró en efectivo: <b>{formatCurrency(calculations.ingresoEfectivo)}</b></span>
                <span>🏦 Entró al banco: <b>{formatCurrency(calculations.ingresoBanco)}</b></span>
                <span>🟡 Quedó fiado: <b>{formatCurrency(calculations.totalFiados)}</b></span>
              </div>
              </div>
            </section>

            {/* ===================== 🔴 EGRESOS ===================== */}
            <section className="bloque bloque-egresos">
              <h3 className="bloque-title egresos accordion-toggle" onClick={() => toggleSection('egresos')}>
                <span>🔴 Gastos y salidas · sale plata{collapsedSections.egresos && <span className="accordion-badge" style={{ background: 'var(--error-glow)', color: 'var(--error)' }}>{formatCurrency(calculations.salidaEfectivo + calculations.salidaBanco)}</span>}</span>
                <svg className={`accordion-chevron ${collapsedSections.egresos ? '' : 'open'}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9" /></svg>
              </h3>
              <div className={`accordion-body ${collapsedSections.egresos ? 'collapsed' : 'expanded'}`} style={{ maxHeight: collapsedSections.egresos ? 0 : '5000px' }}>
              <div className="panel-grid">
                {/* Gastos */}
                <div>
                  <div className="panel-section-title">
                    <span>Gastos</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {!isClosed && (<button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 12, border: '1px solid var(--primary)', color: 'var(--primary)' }} onClick={() => setShowCuentasModal(true)}>Gestionar Cuentas</button>)}
                      {!isClosed && (<button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={addGasto}>+ Agregar</button>)}
                    </div>
                  </div>
                  <div className="data-table-wrapper">
                    <table className="data-table">
                      <thead>
                        <tr><th>Descripción</th><th style={{ width: 150 }}>Forma de Pago</th><th style={{ textAlign: 'right', width: 130 }}>Importe ($)</th>{!isClosed && <th style={{ width: 40 }}></th>}</tr>
                      </thead>
                      <tbody>
                        {cajaData.gastos?.map((g, idx) => (
                          <tr key={idx}>
                            <td>
                              <select className="cell-input" value={g.descripcion} onChange={(e) => handleGastoChange(idx, 'descripcion', e.target.value)} disabled={isClosed} style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: '38px', borderRadius: 'var(--radius-sm)' }}>
                                <option value="">-- Seleccionar Cuenta --</option>
                                {cuentasGasto.map(cat => (<option key={cat.id} value={cat.nombre}>{cat.nombre}</option>))}
                              </select>
                            </td>
                            <td>
                              <select className="cell-input" value={g.medio_pago || 'EFECTIVO'} onChange={(e) => handleGastoChange(idx, 'medio_pago', e.target.value)} disabled={isClosed} style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: '38px', borderRadius: 'var(--radius-sm)' }}>
                                <option value="EFECTIVO">💵 Efectivo</option>
                                <option value="TRANSFERENCIA">🏦 Transferencia</option>
                              </select>
                            </td>
                            <td><input type="number" step="any" className="cell-input number" value={g.importe} onChange={(e) => handleGastoChange(idx, 'importe', e.target.value)} disabled={isClosed} placeholder="0.00" /></td>
                            {!isClosed && (<td><button className="btn-icon-only" onClick={() => removeGasto(idx)} title="Eliminar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg></button></td>)}
                          </tr>
                        ))}
                        {cajaData.gastos?.length === 0 && (<tr><td colSpan={isClosed ? 3 : 4} style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: 12 }}>Sin gastos registrados</td></tr>)}
                        <tr style={{ borderTop: '2px solid var(--border-color)', background: 'rgba(255,255,255,0.02)' }}>
                          <td className="row-total-label" style={{ padding: '12px' }} colSpan={2}>Subtotal Gastos</td>
                          <td className="row-total-value" style={{ padding: '12px', fontSize: 16 }} colSpan={isClosed ? 1 : 2}>{formatCurrency(calculations.totalGastos)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Premios + Regalos */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div className="aux-column" style={{ background: 'rgba(239,68,68,0.04)' }}>
                    <div className="aux-header">
                      <span className="aux-title" style={{ color: 'var(--primary)' }}>Premios pagados</span>
                      <span className="aux-total">{formatCurrency(calculations.totalPremios)}</span>
                    </div>
                    <p className="hint">No es gasto tuyo (lo reintegra la lotería), pero sale plata según cómo lo pagás.</p>
                    <div className="aux-row-list">
                      {premiosList.map((p, idx) => (
                        <div key={idx} className="aux-row-item">
                          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>#{idx + 1}</span>
                          <select className="cell-input" style={{ fontSize: 12, maxWidth: 150, background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: '34px', borderRadius: 'var(--radius-sm)' }} value={p.metodo_pago || 'EFECTIVO'} onChange={(e) => handleAuxChange(idx, 'PREMIO', 'metodo_pago', e.target.value)} disabled={isClosed}>
                            <option value="EFECTIVO">💵 Efectivo</option>
                            <option value="TRANSFERENCIA">🏦 Transfer.</option>
                            <option value="MAYORISTA">Lo paga mayorista</option>
                          </select>
                          <input type="number" step="any" className="cell-input number" style={{ maxWidth: 100, fontSize: 13 }} value={p.importe} onChange={(e) => handleAuxChange(idx, 'PREMIO', 'importe', e.target.value)} disabled={isClosed} placeholder="0.00" />
                          {!isClosed && (<button className="btn-icon-only" style={{ padding: 2 }} onClick={() => removeAuxRow(idx, 'PREMIO')}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="5" y1="12" x2="19" y2="12" /></svg></button>)}
                        </div>
                      ))}
                      {premiosList.length === 0 && (<div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13, fontStyle: 'italic', padding: 8 }}>Sin premios pagados</div>)}
                    </div>
                    {!isClosed && (<button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 12, marginTop: 4 }} onClick={() => addAuxRow('PREMIO')}>+ Agregar Premio</button>)}
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--warning)' }}>Regalos / Vales</span>
                      {!isClosed && (<button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => addAuxRow('REGALO')}>+ Agregar</button>)}
                    </div>
                    <div className="data-table-wrapper">
                      <table className="data-table">
                        <thead>
                          <tr><th>Concepto / Nombre</th><th style={{ textAlign: 'right', width: 140 }}>Importe ($)</th>{!isClosed && <th style={{ width: 40 }}></th>}</tr>
                        </thead>
                        <tbody>
                          {regalosList.map((r, idx) => (
                            <tr key={idx}>
                              <td><input type="text" className="cell-input" value={r.nombre_apellido} onChange={(e) => handleAuxChange(idx, 'REGALO', 'nombre_apellido', e.target.value)} disabled={isClosed} placeholder="Concepto / Nombre" /></td>
                              <td><input type="number" step="any" className="cell-input number" value={r.importe} onChange={(e) => handleAuxChange(idx, 'REGALO', 'importe', e.target.value)} disabled={isClosed} placeholder="0.00" /></td>
                              {!isClosed && (<td><button className="btn-icon-only" onClick={() => removeAuxRow(idx, 'REGALO')} title="Eliminar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg></button></td>)}
                            </tr>
                          ))}
                          {regalosList.length === 0 && (<tr><td colSpan={isClosed ? 2 : 3} style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: 12 }}>Sin regalos / vales registrados</td></tr>)}
                          <tr style={{ borderTop: '2px solid var(--border-color)', background: 'rgba(255,255,255,0.02)' }}>
                            <td className="row-total-label" style={{ padding: '12px' }}>Total Regalos</td>
                            <td className="row-total-value" style={{ padding: '12px', fontSize: 16 }} colSpan={isClosed ? 1 : 2}>{formatCurrency(calculations.totalRegalos)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bloque-resumen egresos">
                <span>💵 Salió en efectivo: <b>{formatCurrency(calculations.salidaEfectivo)}</b></span>
                <span>🏦 Salió del banco: <b>{formatCurrency(calculations.salidaBanco)}</b></span>
                {calculations.premiosMayorista > 0 && (<span>Premios que paga el mayorista: <b>{formatCurrency(calculations.premiosMayorista)}</b></span>)}
              </div>
              </div>
            </section>

            {/* ===================== 🟡 DEUDAS ===================== */}
            <section className="bloque bloque-deudas">
              <h3 className="bloque-title accordion-toggle" style={{ color: 'var(--warning)' }} onClick={() => toggleSection('deudas')}>
                <span>🟡 Fiados / Deudas · lo que te deben{collapsedSections.deudas && <span className="accordion-badge" style={{ background: 'var(--warning-glow)', color: 'var(--warning)' }}>{formatCurrency(calculations.totalFiados)}</span>}</span>
                <svg className={`accordion-chevron ${collapsedSections.deudas ? '' : 'open'}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9" /></svg>
              </h3>
              <div className={`accordion-body ${collapsedSections.deudas ? 'collapsed' : 'expanded'}`} style={{ maxHeight: collapsedSections.deudas ? 0 : '5000px' }}>
              <p className="hint">Lo que fiás NO sale de la caja: queda como deuda del cliente (ya está dentro de las ventas).</p>
              <div className="aux-column" style={{ background: 'transparent', border: 'none', padding: 0 }}>
                <div className="aux-header">
                  <span className="aux-title" style={{ color: 'var(--error)' }}>Fiados otorgados hoy</span>
                  <span className="aux-total">{formatCurrency(calculations.totalFiados)}</span>
                </div>
                <div className="aux-row-list">
                  {deudasList.map((d, idx) => (
                    <div key={idx} className="aux-row-item">
                      <select className="cell-input" style={{ fontSize: 13, background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: '34px', borderRadius: 'var(--radius-sm)' }} value={d.nombre_apellido || ''} onChange={(e) => handleAuxChange(idx, 'DEUDA', 'nombre_apellido', e.target.value)} disabled={isClosed}>
                        <option value="">-- Deudor --</option>
                        {deudores.map(deb => (<option key={deb.id} value={deb.nombre}>{deb.nombre}</option>))}
                      </select>
                      <input type="number" step="any" className="cell-input number" style={{ maxWidth: 90, fontSize: 13 }} value={d.importe} onChange={(e) => handleAuxChange(idx, 'DEUDA', 'importe', e.target.value)} disabled={isClosed} placeholder="0.00" />
                      {!isClosed && (<button className="btn-icon-only" style={{ padding: 2 }} onClick={() => removeAuxRow(idx, 'DEUDA')}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="5" y1="12" x2="19" y2="12" /></svg></button>)}
                    </div>
                  ))}
                  {deudasList.length === 0 && (<div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13, fontStyle: 'italic', padding: 8 }}>Sin fiados registrados</div>)}
                </div>
                {!isClosed && (<button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 12, marginTop: 4 }} onClick={() => addAuxRow('DEUDA')}>+ Agregar Fiado</button>)}
              </div>
              </div>
            </section>

            {/* Bottom Section: Efectivo Real & Diferencia Inputs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, borderTop: '1px solid var(--border-color)', paddingTop: 24 }}>
              <div className="efectivo-real-row" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
                <div className="efectivo-real-field" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: 16, fontWeight: 700 }}>Efectivo Real en Caja ($):</span>
                  <input
                    type="number"
                    step="any"
                    className="cell-input number"
                    style={{ maxWidth: 200, fontSize: 18, fontWeight: 700, background: 'var(--bg-input)', border: '2px solid var(--border-color)', padding: '8px 12px' }}
                    value={cajaData.efectivo_real}
                    onChange={handleEfectivoRealChange}
                    disabled={isClosed}
                    placeholder="0.00"
                  />
                </div>
                <div className="efectivo-real-field" style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 260, justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: 16, color: 'var(--text-secondary)' }}>Diferencia:</span>
                  <span style={{
                    fontSize: 22,
                    fontWeight: 800,
                    color: calculations.diferencia === 0 ? 'var(--success)' : 'var(--error)'
                  }}>
                    {calculations.diferencia > 0 ? '+' : ''}
                    {formatCurrency(calculations.diferencia)}
                  </span>
                </div>
              </div>

              {/* Action Buttons Footer */}
              <div className="footer-actions">
                <div>
                  {isDirty && (
                    <span style={{ color: 'var(--warning)', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                      Tienes cambios sin guardar
                    </span>
                  )}
                </div>

                <div className="action-group">
                  {!isClosed && (
                    <>
                      <button
                        className="btn btn-secondary"
                        onClick={() => loadCaja(fecha)}
                        disabled={loading || !isDirty}
                      >
                        Descartar
                      </button>
                      <button
                        className="btn btn-primary"
                        onClick={handleSave}
                        disabled={loading || !isDirty}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                          <polyline points="17 21 17 13 7 13 7 21" />
                          <polyline points="7 3 7 8 15 8" />
                        </svg>
                        Guardar Planilla
                      </button>
                      <button
                        className="btn btn-success"
                        onClick={() => setShowCloseModal(true)}
                        disabled={loading}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                        Cerrar y Bloquear Caja
                      </button>

                    </>
                  )}
                  {isClosed && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                        Esta caja está archivada y cerrada
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deudores Tab */}
      {activeTab === 'deudores' && (
        <div className="tab-content animate-fade-in">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>Cuentas Corrientes de Deudores</h2>
            <div style={{ display: 'flex', gap: 8, maxWidth: 400, width: '100%' }}>
              <input
                type="text"
                className="cell-input"
                style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: 38 }}
                value={newDeudorNombre}
                onChange={(e) => setNewDeudorNombre(e.target.value)}
                placeholder="Nuevo Cliente (Ej: Pedro Gómez)"
              />
              <button
                className="btn btn-primary"
                style={{ padding: '6px 16px', height: 38 }}
                onClick={async () => {
                  if (!newDeudorNombre.trim()) return;
                  try {
                    await createDeudor(newDeudorNombre.trim());
                    setNewDeudorNombre('');
                    await loadDeudores();
                    await loadDeudoresSaldos();
                  } catch (err) {
                    alert(err.message || 'Error al agregar cliente.');
                  }
                }}
              >
                Registrar
              </button>
            </div>
          </div>

          {/* Summary balance cards */}
          <div className="summary-grid" style={{ marginBottom: 24 }}>
            <div className="kpi-card highlight-primary">
              <span className="kpi-title">Clientes Registrados</span>
              <span className="kpi-value">{deudoresSaldos.length}</span>
            </div>
            <div className="kpi-card highlight-error">
              <span className="kpi-title">Total Deuda Global</span>
              <span className="kpi-value">
                {formatCurrency(deudoresSaldos.reduce((sum, d) => sum + Math.max(0, d.saldo), 0))}
              </span>
            </div>
          </div>

          {/* Debtors List Table */}
          <div className="data-table-wrapper" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 40 }}></th>
                  <th>Cliente / Nombre</th>
                  <th style={{ textAlign: 'right' }} className="hide-on-mobile">Total Fiado ($)</th>
                  <th style={{ textAlign: 'right' }} className="hide-on-mobile">Total Pagado ($)</th>
                  <th style={{ textAlign: 'right', paddingRight: 20 }}>Saldo Pendiente ($)</th>
                </tr>
              </thead>
              <tbody>
                {deudoresSaldos.map((d) => {
                  const isExpanded = expandedDeudorNombre === d.nombre;
                  return (
                    <Fragment key={d.id}>
                      <tr
                        style={{ cursor: 'pointer', background: isExpanded ? 'rgba(255,255,255,0.02)' : 'transparent' }}
                        onClick={async () => {
                          if (isExpanded) {
                            setExpandedDeudorNombre(null);
                            setDeudorHistory([]);
                          } else {
                            setExpandedDeudorNombre(d.nombre);
                            setLoadingHistory(true);
                            try {
                              const hist = await fetchDeudorHistorial(d.nombre);
                              setDeudorHistory(hist);
                            } catch (err) {
                              console.error('Error al cargar historial:', err);
                            } finally {
                              setLoadingHistory(false);
                            }
                          }
                        }}
                      >
                        <td style={{ textAlign: 'center' }}>
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            style={{
                              transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                              transition: 'transform 0.15s ease'
                            }}
                          >
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </td>
                        <td style={{ fontWeight: 600 }}>{d.nombre}</td>
                        <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }} className="hide-on-mobile">{formatCurrency(d.total_deuda)}</td>
                        <td style={{ textAlign: 'right', color: 'var(--success)' }} className="hide-on-mobile">{formatCurrency(d.total_cobro)}</td>
                        <td style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          paddingRight: 20,
                          color: d.saldo > 0 ? 'var(--error)' : 'var(--success)'
                        }}>
                          {formatCurrency(d.saldo)}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr style={{ background: 'rgba(255,255,255,0.01)' }}>
                          <td colSpan={5} className="deudor-detalle-cell" style={{ padding: '12px 24px' }}>
                            <h4 style={{ fontSize: 13, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8, letterSpacing: 0.5 }}>
                              Detalle de Cuenta Corriente: {d.nombre}
                            </h4>
                            <div className="deudor-resumen">
                              <span>Total fiado: <b style={{ color: 'var(--text-secondary)' }}>{formatCurrency(d.total_deuda)}</b></span>
                              <span>Total pagado: <b style={{ color: 'var(--success)' }}>{formatCurrency(d.total_cobro)}</b></span>
                              <span>Saldo pendiente: <b style={{ color: d.saldo > 0 ? 'var(--error)' : 'var(--success)' }}>{formatCurrency(d.saldo)}</b></span>
                            </div>
                            {loadingHistory ? (
                              <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Cargando historial...</p>
                            ) : deudorHistory.length === 0 ? (
                              <p style={{ fontSize: 13, color: 'var(--text-muted)', fontStyle: 'italic' }}>Sin movimientos registrados en caja para este cliente.</p>
                            ) : (
                              <div className="data-table-wrapper" style={{ maxHeight: 200, overflowY: 'auto' }}>
                                <table className="data-table" style={{ fontSize: 13 }}>
                                  <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                                      <th>Fecha</th>
                                      <th>Operación</th>
                                      <th>Método</th>
                                      <th style={{ textAlign: 'right' }}>Importe</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {deudorHistory.map((h) => (
                                      <tr key={h.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.01)' }}>
                                        <td>{h.fecha}</td>
                                        <td style={{ fontWeight: 600, color: h.tipo === 'DEUDA' ? 'var(--error)' : 'var(--success)' }}>
                                          {h.tipo === 'DEUDA' ? 'Fiado / Deuda' : 'Cobro de Fiado'}
                                        </td>
                                        <td>{h.tipo === 'COBRO' ? (h.metodo_pago === 'TRANSFERENCIA' ? 'Transferencia' : 'Efectivo') : '-'}</td>
                                        <td style={{
                                          textAlign: 'right',
                                          fontWeight: 600,
                                          color: h.tipo === 'DEUDA' ? 'var(--error)' : 'var(--success)'
                                        }}>
                                          {h.tipo === 'DEUDA' ? '+' : '-'} {formatCurrency(h.importe)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-color)' }}>
                              {d.saldo > 0.005 ? (
                                <span style={{ fontSize: 13, color: 'var(--warning)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                                  No se puede eliminar: debe {formatCurrency(d.saldo)}. Cobrá la deuda primero.
                                </span>
                              ) : (
                                <button className="btn btn-danger" style={{ width: '100%', maxWidth: 280 }} onClick={async () => {
                                  if (confirm(`¿Eliminar al cliente "${d.nombre}" permanentemente?`)) {
                                    try {
                                      await deleteDeudor(d.id);
                                      setExpandedDeudorNombre(null);
                                      setDeudorHistory([]);
                                      await loadDeudores();
                                      await loadDeudoresSaldos();
                                    } catch (err) {
                                      alert(err.message || 'Error al eliminar cliente.');
                                    }
                                  }
                                }}>
                                  🗑 Eliminar cliente
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {deudoresSaldos.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: 24 }}>
                      No hay clientes deudores registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Resumen de Cuentas Tab */}
      {activeTab === 'resumen' && (
        <div className="tab-content animate-fade-in">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>Resumen de Gastos por Cuenta</h2>
            
            {/* Date Filters */}
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="date-picker-wrapper" style={{ minWidth: 160 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 6 }}>Desde:</span>
                <input
                  type="date"
                  className="date-input"
                  style={{ fontSize: 13, padding: '4px 8px' }}
                  value={fechaInicioResumen}
                  onChange={(e) => setFechaInicioResumen(e.target.value)}
                />
              </div>
              <div className="date-picker-wrapper" style={{ minWidth: 160 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 6 }}>Hasta:</span>
                <input
                  type="date"
                  className="date-input"
                  style={{ fontSize: 13, padding: '4px 8px' }}
                  value={fechaFinResumen}
                  onChange={(e) => setFechaFinResumen(e.target.value)}
                />
              </div>
              {(fechaInicioResumen || fechaFinResumen) && (
                <button
                  className="btn btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() => {
                    setFechaInicioResumen('');
                    setFechaFinResumen('');
                  }}
                >
                  Limpiar Filtros
                </button>
              )}
            </div>
          </div>

          {/* Cards */}
          <div className="summary-grid" style={{ marginBottom: 24 }}>
            <div className="kpi-card highlight-primary">
              <span className="kpi-title">Cuentas con Gastos</span>
              <span className="kpi-value">{resumenGastos.length}</span>
            </div>
            <div className="kpi-card highlight-error">
              <span className="kpi-title">Gasto Total Acumulado</span>
              <span className="kpi-value">
                {formatCurrency(resumenGastos.reduce((sum, r) => sum + (r.total_gastado || 0), 0))}
              </span>
            </div>
          </div>

          {/* Accounts Summary Table */}
          <div className="data-table-wrapper" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 40 }}></th>
                  <th>Cuenta de Gasto</th>
                  <th style={{ textAlign: 'center', width: 180 }} className="hide-on-mobile">Transacciones</th>
                  <th style={{ textAlign: 'right', paddingRight: 20, width: 220 }}>Total Gastado ($)</th>
                </tr>
              </thead>
              <tbody>
                {resumenGastos.map((r) => {
                  const isExpanded = expandedResumenCuenta === r.cuenta;
                  const cuentaDetalles = detallesGastos.filter(d => d.cuenta === r.cuenta);
                  
                  return (
                    <Fragment key={r.cuenta}>
                      <tr
                        style={{ cursor: 'pointer', background: isExpanded ? 'rgba(255,255,255,0.02)' : 'transparent' }}
                        onClick={() => {
                          setExpandedResumenCuenta(isExpanded ? null : r.cuenta);
                        }}
                      >
                        <td style={{ textAlign: 'center' }}>
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            style={{
                              transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                              transition: 'transform 0.15s ease'
                            }}
                          >
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </td>
                        <td style={{ fontWeight: 600 }}>{r.cuenta}</td>
                        <td style={{ textAlign: 'center', color: 'var(--text-secondary)' }} className="hide-on-mobile">{r.cantidad_transacciones}</td>
                        <td style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          paddingRight: 20,
                          color: 'var(--error)'
                        }}>
                          {formatCurrency(r.total_gastado)}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr style={{ background: 'rgba(255,255,255,0.01)' }}>
                          <td colSpan={4} style={{ padding: '12px 24px' }}>
                            <h4 style={{ fontSize: 13, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8, letterSpacing: 0.5 }}>
                              Detalle de Transacciones: {r.cuenta}
                            </h4>
                            {cuentaDetalles.length === 0 ? (
                              <p style={{ fontSize: 13, color: 'var(--text-muted)', fontStyle: 'italic' }}>Sin detalles registrados.</p>
                            ) : (
                              <div className="data-table-wrapper" style={{ maxHeight: 200, overflowY: 'auto' }}>
                                <table className="data-table" style={{ fontSize: 13 }}>
                                  <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                                      <th>Fecha</th>
                                      <th>Caja / Turno</th>
                                      <th style={{ textAlign: 'right' }}>Importe</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {cuentaDetalles.map((det) => (
                                      <tr key={det.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.01)' }}>
                                        <td>{det.fecha}</td>
                                        <td>{det.caja_nombre || 'Caja 1'}</td>
                                        <td style={{
                                          textAlign: 'right',
                                          fontWeight: 600,
                                          color: 'var(--error)'
                                        }}>
                                          {formatCurrency(det.importe)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {resumenGastos.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: 24 }}>
                      No hay gastos registrados en el rango seleccionado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Balance Mensual Tab */}
      {activeTab === 'mensual' && (
        <div className="tab-content animate-fade-in">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>Balance del Mes</h2>
            <div className="date-picker-wrapper">
              <span style={{ fontSize: 13, color: 'var(--text-muted)', marginRight: 6 }}>Mes:</span>
              <input
                type="month"
                className="date-input"
                value={mesResumen}
                onChange={(e) => setMesResumen(e.target.value)}
              />
            </div>
          </div>

          {mensualData && (
            <>
              {/* Ganancia del mes */}
              <h3 className="panel-section-title">Ganancia del mes (comisión 14,99%)</h3>
              <div className="summary-grid" style={{ marginBottom: 28 }}>
                <div className="kpi-card" style={{ borderLeft: '4px solid var(--warning)' }}>
                  <span className="kpi-title">Comisión (Ganancia)</span>
                  <span className="kpi-value">{formatCurrency(mensualData.comision_mes)}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Ventas: {formatCurrency(mensualData.ventas_mes)}</span>
                </div>
                <div className="kpi-card highlight-error">
                  <span className="kpi-title">Egresos (sin pago a mayorista)</span>
                  <span className="kpi-value">{formatCurrency(mensualData.egresos_mes)}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Gastos {formatCurrency((mensualData.gastos_mes || 0) - (mensualData.pago_mayorista_mes || 0))} · Vales {formatCurrency(mensualData.regalos_mes)}</span>
                </div>
                <div className={`kpi-card discrepancy-card ${mensualData.resultado_mes >= 0 ? 'balanced' : 'unbalanced'}`}>
                  <span className="kpi-title">Resultado del mes</span>
                  <span className="kpi-value">{mensualData.resultado_mes > 0 ? '+' : ''}{formatCurrency(mensualData.resultado_mes)}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Comisión − Egresos</span>
                </div>
              </div>

              {/* Estado actual: efectivo y banco */}
              <h3 className="panel-section-title">¿Dónde está la plata? (estado actual)</h3>
              <div className="summary-grid" style={{ marginBottom: 28 }}>
                <div className="kpi-card highlight-success">
                  <span className="kpi-title">💵 En Efectivo</span>
                  <span className="kpi-value">{formatCurrency(mensualData.efectivo_actual)}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Efectivo en la última caja</span>
                </div>
                <div className="kpi-card highlight-primary">
                  <span className="kpi-title">🏦 En Banco / Billetera</span>
                  <span className="kpi-value">{formatCurrency(mensualData.banco_actual)}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Entró por transferencia − salió por transferencia</span>
                </div>
              </div>

              {/* Detalle de movimientos del mes */}
              <h3 className="panel-section-title">Detalle del mes</h3>
              <div className="data-table-wrapper" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
                <table className="data-table">
                  <tbody>
                    <tr><td style={{ fontWeight: 500 }}>Ventas</td><td className="row-total-value" style={{ color: 'var(--success)' }}>{formatCurrency(mensualData.ventas_mes)}</td></tr>
                    <tr><td style={{ fontWeight: 500 }}>Comisión (14,99%)</td><td className="row-total-value" style={{ color: 'var(--warning)' }}>{formatCurrency(mensualData.comision_mes)}</td></tr>
                    <tr><td style={{ fontWeight: 500 }}>Cobros de fiados</td><td className="row-total-value">{formatCurrency(mensualData.cobros_mes)}</td></tr>
                    <tr><td style={{ fontWeight: 500 }}>Gastos (todos)</td><td className="row-total-value" style={{ color: 'var(--error)' }}>{formatCurrency(mensualData.gastos_mes)}</td></tr>
                    <tr><td style={{ fontWeight: 500, color: 'var(--text-muted)' }}>· de eso, Pago a Mayorista (no afecta resultado)</td><td className="row-total-value" style={{ color: 'var(--text-muted)' }}>{formatCurrency(mensualData.pago_mayorista_mes)}</td></tr>
                    <tr><td style={{ fontWeight: 500 }}>Regalos / Vales</td><td className="row-total-value" style={{ color: 'var(--error)' }}>{formatCurrency(mensualData.regalos_mes)}</td></tr>
                    <tr><td style={{ fontWeight: 500 }}>Premios pagados</td><td className="row-total-value">{formatCurrency(mensualData.premios_mes)}</td></tr>
                    <tr><td style={{ fontWeight: 500 }}>Transferencias bancarias</td><td className="row-total-value">{formatCurrency(mensualData.transferencias_mes)}</td></tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Historial Tab */}
      {activeTab === 'historial' && (
        <div className="tab-content animate-fade-in">
          <div className="history-controls">
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>Historial de Planillas Diarias</h2>
            <button className="btn btn-secondary" onClick={loadHistorial} disabled={loading}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
              </svg>
              Actualizar
            </button>
          </div>

          <div className="history-card-list">
            {historialList.map((h, index) => {
              const diff = Number(h.diferencia) || 0;
              const isClosedRow = h.cerrado === 1;

              return (
                <div
                  key={h.id}
                  className="history-card"
                  onClick={async () => {
                    setFecha(h.fecha);
                    await loadCaja(h.fecha, h.id);
                    setActiveTab('diario');
                  }}
                >
                  <div className="history-date" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span>{h.fecha}</span>
                    <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)' }}>({h.nombre})</span>
                  </div>
                  <div>
                    <div className="history-stat-label">Estado</div>
                    <span className={`status-badge ${isClosedRow ? 'closed' : 'open'}`} style={{ display: 'inline-flex', padding: '2px 8px', fontSize: 11 }}>
                      {isClosedRow ? 'Cerrada' : 'Abierta'}
                    </span>
                  </div>
                  <div>
                    <div className="history-stat-label">Saldo Inicial</div>
                    <div className="history-stat-value">{formatCurrency(h.saldo_inicial)}</div>
                  </div>
                  <div>
                    <div className="history-stat-label">Ventas</div>
                    <div className="history-stat-value" style={{ color: 'var(--success)' }}>{formatCurrency(h.total_ventas)}</div>
                  </div>
                  <div>
                    <div className="history-stat-label">Gastos</div>
                    <div className="history-stat-value" style={{ color: 'var(--error)' }}>{formatCurrency(h.total_gastos)}</div>
                  </div>
                  <div>
                    <div className="history-stat-label">Efectivo Real</div>
                    <div className="history-stat-value">{formatCurrency(h.efectivo_real)}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="history-stat-label">Diferencia</div>
                    <span className={`history-difference-badge ${diff === 0 ? 'zero' : 'nonzero'}`}>
                      {diff > 0 ? '+' : ''}
                      {formatCurrency(diff)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', minWidth: 100 }} onClick={(e) => e.stopPropagation()}>
                    {index === 0 && (
                      <button
                        className="btn btn-danger"
                        style={{
                          padding: '5px 12px',
                          fontSize: 12,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          borderRadius: 'var(--radius-sm)'
                        }}
                        title="Eliminar esta caja (solo se puede eliminar la última)"
                        onClick={() => setCajaToDelete({ id: h.id, nombre: h.nombre, fecha: h.fecha })}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {historialList.length === 0 && !loading && (
              <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                No hay planillas de caja registradas en la base de datos.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Dialogs */}

      {/* 1. Daily Close Modal Confirmation */}
      {showCloseModal && (
        <div className="modal-overlay">
          <div className="modal-container">
            <h3 className="modal-header">Confirmar Cierre de Caja</h3>
            <div className="modal-body">
              <p style={{ marginBottom: 12 }}>¿Estás seguro que deseas cerrar la caja diaria para el día <strong>{fecha}</strong>?</p>
              <p style={{ color: 'var(--error)', fontWeight: 600 }}>Esta acción es irreversible. Una vez cerrada, la planilla no podrá ser modificada ni guardada de nuevo.</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowCloseModal(false)}>
                Cancelar
              </button>
              <button className="btn btn-danger" onClick={handleCloseCaja}>
                Cerrar Definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Unsaved Changes Warning Modal */}
      {showUnsavedWarning && (
        <div className="modal-overlay">
          <div className="modal-container">
            <h3 className="modal-header">Cambios sin Guardar</h3>
            <div className="modal-body">
              <p>Tienes modificaciones locales sin guardar en esta planilla de caja diaria.</p>
              <p style={{ marginTop: 10, fontWeight: 500 }}>¿Deseas descartar los cambios y continuar?</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowUnsavedWarning(null)}>
                Volver a la Planilla
              </button>
              <button className="btn btn-danger" onClick={confirmUnsavedDiscard}>
                Descartar Cambios
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Manage Expense Accounts Modal */}
      {showCuentasModal && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: 500 }}>
            <h3 className="modal-header">Gestionar Cuentas de Gasto</h3>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="cell-input"
                  style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: 38 }}
                  value={newCuentaNombre}
                  onChange={(e) => setNewCuentaNombre(e.target.value)}
                  placeholder="Nueva Cuenta (Ej: Limpieza)"
                />
                <button
                  className="btn btn-primary"
                  style={{ padding: '6px 16px', height: 38 }}
                  onClick={async () => {
                    if (!newCuentaNombre.trim()) return;
                    try {
                      await createCuentaGasto(newCuentaNombre.trim());
                      setNewCuentaNombre('');
                      await loadCuentasGasto();
                    } catch (err) {
                      alert(err.message || 'Error al crear la cuenta.');
                    }
                  }}
                >
                  Agregar
                </button>
              </div>
              
              <div style={{ maxHeight: 250, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--border-color)', padding: 10, borderRadius: 'var(--radius-md)' }}>
                {cuentasGasto.map(cat => (
                  <div key={cat.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', background: 'rgba(255,255,255,0.01)', borderRadius: 'var(--radius-sm)' }}>
                    <span style={{ fontSize: 14, fontWeight: 500 }}>{cat.nombre}</span>
                    <button
                      className="btn-icon-only"
                      style={{ padding: 4 }}
                      onClick={async () => {
                        if (confirm(`¿Eliminar la cuenta "${cat.nombre}"?`)) {
                          try {
                            await deleteCuentaGasto(cat.id);
                            await loadCuentasGasto();
                          } catch (err) {
                            alert(err.message || 'Error al eliminar la cuenta.');
                          }
                        }
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                ))}
                {cuentasGasto.length === 0 && (
                  <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13, fontStyle: 'italic', padding: 8 }}>
                    No hay cuentas de gasto registradas.
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowCuentasModal(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Open New Shift/Box Modal */}
      {cajaToDelete && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: 450 }}>
            <h3 className="modal-header" style={{ borderBottom: '1px solid var(--error)', color: 'var(--error)' }}>Eliminar Caja</h3>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ fontSize: 14 }}>
                ¿Estás seguro que deseas eliminar la caja <strong>{cajaToDelete.nombre}</strong> del día <strong>{cajaToDelete.fecha}</strong>?
              </p>
              <p style={{ color: 'var(--error)', fontWeight: 600, fontSize: 13 }}>
                Esta acción es irreversible y borrará de forma definitiva todas las ventas, gastos, cobros, deudas y transferencias registradas en esta caja.
              </p>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Nota: Solo puedes eliminar esta caja si es la última registrada en el sistema.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setCajaToDelete(null)}>
                Cancelar
              </button>
              <button className="btn btn-danger" onClick={handleDeleteCaja} disabled={loading}>
                Eliminar Definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
      {showNewCajaModal && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: 400 }}>
            <h3 className="modal-header">Abrir Nuevo Turno / Caja</h3>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                Ingresa el nombre para el nuevo turno o empleado que operará esta caja (ej. "Turno Tarde", "Juan - Tarde").
              </p>
              <input
                type="text"
                className="cell-input"
                style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', height: 38, fontSize: 14 }}
                value={newCajaNombre}
                onChange={(e) => setNewCajaNombre(e.target.value)}
                placeholder="Nombre del Turno/Empleado"
                autoFocus
              />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowNewCajaModal(false)}>
                Cancelar
              </button>
              <button className="btn btn-primary" onClick={handleCreateNewCaja} disabled={!newCajaNombre.trim() || loading}>
                Abrir Turno
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// Pantalla de suscripción vencida
// ============================================================
function ExpiredScreen({ account, onLogout }) {
  return (
    <div className="login-screen">
      <div className="login-card" style={{ textAlign: 'center', gap: 16 }}>
        <div style={{ fontSize: 44 }}>🔒</div>
        <h1 style={{ fontSize: 22, fontWeight: 700 }}>Suscripción vencida</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          {account?.activo === 0
            ? 'Tu cuenta fue desactivada. Comunicate con el administrador para reactivarla.'
            : 'Tu suscripción mensual venció. Comunicate con el administrador para renovarla y seguir usando el sistema.'}
        </p>
        <button className="btn btn-secondary" onClick={onLogout}>Cerrar sesión</button>
      </div>
    </div>
  );
}

// ============================================================
// Raíz: maneja autenticación y enruta a la pantalla correcta
// ============================================================
function App() {
  const [account, setAccount] = useState(null);
  const [checking, setChecking] = useState(true);

  const loadAccount = async () => {
    if (!getToken()) {
      setAccount(null);
      setChecking(false);
      return;
    }
    try {
      const me = await fetchMe();
      setAccount(me);
    } catch {
      clearToken();
      setAccount(null);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => { loadAccount(); }, []);

  // Reaccionar a sesión inválida (401) o suscripción vencida (403) en cualquier llamada
  useEffect(() => {
    const onUnauthorized = () => { clearToken(); setAccount(null); };
    const onExpired = (e) => {
      setAccount(prev => prev ? { ...prev, vencida: true, activo: e.detail?.code === 'INACTIVE' ? 0 : prev.activo } : prev);
    };
    window.addEventListener('auth:unauthorized', onUnauthorized);
    window.addEventListener('auth:expired', onExpired);
    return () => {
      window.removeEventListener('auth:unauthorized', onUnauthorized);
      window.removeEventListener('auth:expired', onExpired);
    };
  }, []);

  const handleLogout = () => {
    clearToken();
    setAccount(null);
  };

  if (checking) {
    return (
      <div className="login-screen">
        <p style={{ color: 'var(--text-secondary)' }}>Cargando...</p>
      </div>
    );
  }

  if (!account) {
    return <Login onLoggedIn={(ag) => setAccount({ ...ag, vencida: !ag.es_admin && (!ag.activo || !ag.pagado_hasta || ag.pagado_hasta < new Date().toISOString().slice(0, 10)) })} />;
  }

  if (account.es_admin) {
    return <AdminPanel account={account} onLogout={handleLogout} />;
  }

  if (account.vencida) {
    return <ExpiredScreen account={account} onLogout={handleLogout} />;
  }

  return <CajaApp account={account} onLogout={handleLogout} />;
}

export default App;
