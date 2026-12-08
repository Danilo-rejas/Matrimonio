import {
  db, auth, CORREOS_GOOGLE, CORREOS_CONTRASENA,
  onAuthStateChanged, signInWithEmailAndPassword, signOut,
  GoogleAuthProvider, signInWithPopup,
  collection, doc, addDoc, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, writeBatch, serverTimestamp, Timestamp
} from './firebase-config.js?v=3';
import { apellidoDe, ordenarPorApellido, crearPdf } from './ubicacion.js?v=3';

// ---------- Elementos ----------
const $ = (id) => document.getElementById(id);
const loginView = $('login-view');
const panelView = $('panel-view');
const loginForm = $('login-form');
const loginStatus = $('login-status');
const logoutBtn = $('logout-btn');
const statsEl = $('stats');
const toastEl = $('toast');

// ---------- Estado ----------
const state = { invitados: [], mesas: [], rsvps: [] };
let detenerEscuchas = [];

// Enlace base de la invitación: la misma dirección del sitio sin "/admin"
const BASE_URL = window.location.href.replace(/admin(\.html)?(\?.*)?(#.*)?$/, '');
$('base-url').textContent = BASE_URL;

const PLANTILLA_DEFAULT =
`¡Hola {nombre}! 💛
Con mucha alegría queremos invitarte a nuestra boda, el sábado 12 de diciembre de 2026.

Hemos reservado {pases} para ti. Esta es tu invitación personal, ahí puedes ver todos los detalles y confirmar tu asistencia:
{enlace}

Con cariño,
Alondra & Julio`;

// Iconos de los botones (trazos estilo Lucide; WhatsApp relleno)
const svg = (d, relleno) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${relleno
  ? 'fill="currentColor"'
  : 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;
const ICONO = {
  enlace: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  whatsapp: svg('<path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.44-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.08-.13-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89a11.82 11.82 0 0 0-3.48-8.41Z"/>', true),
  editar: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  borrar: svg('<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>'),
  telefono: svg('<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92Z"/>'),
  personas: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
  mesa: svg('<circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="3.5" r="1.5"/><circle cx="12" cy="20.5" r="1.5"/><circle cx="3.5" cy="12" r="1.5"/><circle cx="20.5" cy="12" r="1.5"/>'),
  // Globo: marca a los niños y a las mesas de niños
  nino: svg('<path d="M12 15.5c3.3 0 6-2.8 6-6.3S15.3 3 12 3 6 5.7 6 9.2s2.7 6.3 6 6.3Z"/><path d="m11 15.5-.6 1.6h3.2l-.6-1.6"/><path d="M12 17.1c0 1.6-1.6 2.2-1 3.9"/>')
};

// Cuenta regresiva bajo los nombres: "faltan 73 días"
(function cuentaRegresiva() {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const dias = Math.round((new Date(2026, 11, 12) - hoy) / 86400000);
  $('cuenta-regresiva').textContent = dias > 1 ? `faltan ${dias} días`
    : dias === 1 ? '¡es mañana!'
      : dias === 0 ? '¡hoy es el gran día!'
        : '¡recién casados!';
})();

// =====================================================================
// LOGIN
// =====================================================================
loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginStatus.textContent = 'Ingresando...';
  loginStatus.className = 'form-status';
  try {
    await signInWithEmailAndPassword(auth, $('email').value.trim(), $('password').value);
  } catch (err) {
    console.error(err);
    loginStatus.textContent = err.code === 'auth/invalid-api-key' || err.code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key.'
      ? 'Falta pegar la configuración de Firebase en js/firebase-config.js.'
      : 'Correo o contraseña incorrectos.';
    loginStatus.className = 'form-status form-status--error';
  }
});

$('google-btn').addEventListener('click', async () => {
  loginStatus.textContent = 'Abriendo Google...';
  loginStatus.className = 'form-status';
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (err) {
    console.error(err);
    if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
      loginStatus.textContent = '';
      return;
    }
    loginStatus.textContent = err.code === 'auth/operation-not-allowed'
      ? 'Falta activar Google en Firebase: Authentication → Sign-in method → Google.'
      : err.code === 'auth/unauthorized-domain'
        ? 'Este dominio no está autorizado en Firebase (Authentication → Settings → Dominios autorizados).'
        : 'No se pudo entrar con Google.';
    loginStatus.className = 'form-status form-status--error';
  }
});

logoutBtn.addEventListener('click', () => signOut(auth));

function correoAutorizado(user) {
  const correo = (user.email || '').toLowerCase();
  const enLista = (lista) => lista.map((c) => c.toLowerCase()).includes(correo);
  const conContrasena = user.providerData.some((p) => p.providerId === 'password');
  return (user.emailVerified && enLista(CORREOS_GOOGLE))
    || (conContrasena && enLista(CORREOS_CONTRASENA));
}

onAuthStateChanged(auth, (user) => {
  if (user && !correoAutorizado(user)) {
    signOut(auth);
    loginStatus.textContent = `La cuenta ${user.email} no está autorizada para este panel.`;
    loginStatus.className = 'form-status form-status--error';
    return;
  }
  if (user) {
    loginView.style.display = 'none';
    panelView.style.display = 'grid';
    $('user-email').textContent = user.email || '';
    escuchar();
  } else {
    loginView.style.display = 'block';
    panelView.style.display = 'none';
    detenerEscuchas.forEach((fn) => fn());
    detenerEscuchas = [];
  }
});

// =====================================================================
// DATOS (tiempo real: cada cambio en Firestore vuelve a dibujar el panel)
// =====================================================================
function escuchar() {
  if (detenerEscuchas.length) return;

  const aLista = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const onError = (err) => {
    console.error(err);
    toast('No se pudieron leer los datos. Revisa las reglas de Firestore.');
  };

  detenerEscuchas.push(
    onSnapshot(query(collection(db, 'invitados'), orderBy('nombre')), (snap) => {
      state.invitados = aLista(snap);
      render();
      migrarRespuestasAntiguas();
    }, onError),
    onSnapshot(query(collection(db, 'mesas'), orderBy('orden')), (snap) => {
      state.mesas = aLista(snap);
      render();
    }, onError),
    onSnapshot(query(collection(db, 'rsvps'), orderBy('creadoEn', 'desc')), (snap) => {
      state.rsvps = aLista(snap);
      render();
      migrarRespuestasAntiguas();
    }, onError)
  );
}

// Última respuesta de cada invitado (los rsvps vienen ordenados del más nuevo al más viejo)
function respuestaDe(invitadoId) {
  return state.rsvps.find((r) => r.invitadoId === invitadoId) || null;
}

// Las respuestas ahora se guardan con el código del enlace como id (rsvps/CODIGO),
// así el invitado que vuelve a abrir su enlace ve que ya respondió y no puede
// responder otra vez. Las que llegaron antes tienen un id cualquiera: se pasan
// a rsvps/CODIGO (copiar y borrar en un mismo lote). Si alguien respondió varias
// veces, se pasa la última y las anteriores quedan como estaban.
let migrando = false;
async function migrarRespuestasAntiguas() {
  if (migrando) return;
  const ids = new Set(state.rsvps.map((r) => r.id));
  const pendientes = state.invitados
    .filter((inv) => inv.codigo && !ids.has(inv.codigo) && respuestaDe(inv.id));
  if (!pendientes.length) return;

  migrando = true;
  try {
    for (let i = 0; i < pendientes.length; i += 200) {
      const batch = writeBatch(db);
      for (const inv of pendientes.slice(i, i + 200)) {
        const { id, ...datos } = respuestaDe(inv.id);
        batch.set(doc(db, 'rsvps', inv.codigo), datos);
        batch.delete(doc(db, 'rsvps', id));
      }
      await batch.commit();
    }
  } catch (err) {
    console.error(err);
  }
  migrando = false;
}

// 'confirmo' | 'no_asiste' | 'sin_respuesta'
function estadoDe(inv) {
  const r = respuestaDe(inv.id);
  if (!r) return 'sin_respuesta';
  return r.asiste === false ? 'no_asiste' : 'confirmo';
}

// Pases que ocupan silla: los confirmados; si no respondió, los reservados
// Pases reservados a un invitado (adultos + niños)
function pasesDe(inv) {
  return (Number(inv.maxAdultos) || 0) + (Number(inv.maxNinos) || 0);
}

// "2 adultos y 1 niño"
function personasTxt(a, n) {
  const partes = [];
  if (a) partes.push(`${a} ${a === 1 ? 'adulto' : 'adultos'}`);
  if (n) partes.push(`${n} ${n === 1 ? 'niño' : 'niños'}`);
  return partes.join(' y ') || '0 pases';
}

function pasesTxt(inv) {
  return personasTxt(Number(inv.maxAdultos) || 0, Number(inv.maxNinos) || 0);
}

// Para el mensaje de WhatsApp: "2 pases" o, si hay niños, "3 pases (2 adultos y 1 niño)"
function pasesMensaje(inv) {
  const total = pasesDe(inv);
  const txt = `${total} ${total === 1 ? 'pase' : 'pases'}`;
  return Number(inv.maxNinos) ? `${txt} (${pasesTxt(inv)})` : txt;
}

function pasesOcupados(inv) {
  const r = respuestaDe(inv.id);
  if (!r) return pasesDe(inv);
  return r.asiste === false ? 0 : Number(r.cantidadPases) || 0;
}

// Lo mismo, separado en adultos y niños
function ocupaDe(inv) {
  const r = respuestaDe(inv.id);
  if (!r) return { adultos: Number(inv.maxAdultos) || 0, ninos: Number(inv.maxNinos) || 0 };
  if (r.asiste === false) return { adultos: 0, ninos: 0 };
  const ninos = Number(r.pasesNinos) || 0;
  const adultos = r.pasesAdultos != null ? Number(r.pasesAdultos) || 0 : Math.max(0, (Number(r.cantidadPases) || 0) - ninos);
  return { adultos, ninos };
}

function enlaceDe(inv) {
  return `${BASE_URL}?inv=${encodeURIComponent(inv.codigo)}`;
}

function telefonoWa(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 8) d = '591' + d; // número boliviano sin código de país
  return d;
}

function mensajeWa(inv) {
  const plantilla = localStorage.getItem('wa_plantilla') || PLANTILLA_DEFAULT;
  const pases = pasesMensaje(inv);
  return plantilla
    .replaceAll('{nombre}', inv.nombre)
    .replaceAll('{pases}', pases)
    .replaceAll('{enlace}', enlaceDe(inv));
}

function urlWa(inv) {
  const tel = telefonoWa(inv.telefono);
  const texto = encodeURIComponent(mensajeWa(inv));
  return tel ? `https://wa.me/${tel}?text=${texto}` : `https://wa.me/?text=${texto}`;
}

// Lo único que el invitado puede leer con su código (ver firestore.rules)
function enlacePublico(invitadoId, datos) {
  return { invitadoId, nombre: datos.nombre, maxAdultos: datos.maxAdultos, maxNinos: datos.maxNinos };
}

function nuevoCodigo() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36)).join('').slice(0, 10);
}

function fechaDe(valor) {
  if (!valor) return null;
  if (valor instanceof Timestamp) return valor.toDate();
  if (typeof valor.toDate === 'function') return valor.toDate();
  const d = new Date(valor);
  return isNaN(d) ? null : d;
}

// =====================================================================
// RENDER GENERAL
// =====================================================================
function render() {
  renderStats();
  renderInvitados();
  renderAsistencia();
  renderMesas();
  renderUbicacion();
  renderRespuestas();
}

function renderStats() {
  const total = state.invitados.length;
  const confirmados = state.invitados.filter((i) => estadoDe(i) === 'confirmo');
  const personas = confirmados.reduce((s, i) => s + pasesOcupados(i), 0);
  // Total que se espera: los que confirmaron + los pases de quienes aún no responden
  const todas = state.invitados.reduce((s, i) => { const o = ocupaDe(i); return s + o.adultos + o.ninos; }, 0);
  const pendientes = todas - personas;
  statsEl.innerHTML = `<strong>${todas}</strong> personas en total · <strong>${personas}</strong> confirmaron por la página`
    + (pendientes ? ` · <strong>${pendientes}</strong> sin responder` : '')
    + ` · ${total} invitaciones`;
}

// Iniciales para el avatar: "Familia Pérez López" → "FP"
function iniciales(nombre) {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  const letras = partes.slice(0, 2).map((p) => p[0]);
  return (letras.join('') || '?').toUpperCase();
}

// Color del avatar (1-4), siempre el mismo para el mismo nombre
function tonoAvatar(nombre) {
  let h = 0;
  for (const c of String(nombre || '')) h = (h * 31 + c.charCodeAt(0)) % 997;
  return (h % 4) + 1;
}

// =====================================================================
// PESTAÑAS
// =====================================================================
$('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab');
  if (!btn) return;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t === btn));
  document.querySelectorAll('.tab-panel').forEach((p) =>
    p.classList.toggle('is-active', p.id === `tab-${btn.dataset.tab}`)
  );
  $('page-title').textContent = btn.dataset.titulo || btn.textContent.trim();
  window.scrollTo({ top: 0 });
});

// =====================================================================
// PARTE 1 · INVITADOS + ENLACE ÚNICO + WHATSAPP
// =====================================================================
const invForm = $('inv-form');
const invStatus = $('inv-status');

$('wa-plantilla').value = localStorage.getItem('wa_plantilla') || PLANTILLA_DEFAULT;
$('wa-guardar').addEventListener('click', () => {
  localStorage.setItem('wa_plantilla', $('wa-plantilla').value);
  render();
  toast('Mensaje guardado');
});
$('wa-restaurar').addEventListener('click', () => {
  localStorage.removeItem('wa_plantilla');
  $('wa-plantilla').value = PLANTILLA_DEFAULT;
  render();
  toast('Mensaje restaurado');
});

invForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('inv-id').value;
  const datos = {
    nombre: $('inv-nombre').value.trim(),
    telefono: $('inv-telefono').value.trim(),
    maxAdultos: Number($('inv-adultos').value) || 0,
    maxNinos: Number($('inv-ninos').value) || 0,
    notas: $('inv-notas').value.trim(),
    apellido: $('inv-apellido').value.trim()
  };
  if (!datos.nombre) return;
  if (datos.maxAdultos + datos.maxNinos === 0) {
    invStatus.textContent = 'Indica al menos un pase (adultos o niños).';
    invStatus.className = 'form-status form-status--error';
    return;
  }

  invStatus.textContent = 'Guardando...';
  invStatus.className = 'form-status';

  try {
    const batch = writeBatch(db);
    if (id) {
      const inv = state.invitados.find((i) => i.id === id);
      batch.update(doc(db, 'invitados', id), datos);
      // El enlace público guarda solo nombre y pases: mantenerlo sincronizado
      batch.set(doc(db, 'enlaces', inv.codigo), enlacePublico(id, datos));
    } else {
      const codigo = nuevoCodigo();
      const ref = doc(collection(db, 'invitados'));
      batch.set(ref, { ...datos, codigo, mesaId: null, mesaNinosId: null, creadoEn: serverTimestamp() });
      batch.set(doc(db, 'enlaces', codigo), enlacePublico(ref.id, datos));
    }
    await batch.commit();
  } catch (err) {
    console.error(err);
    invStatus.textContent = 'No se pudo guardar. Revisa la configuración y las reglas de Firebase.';
    invStatus.className = 'form-status form-status--error';
    return;
  }
  invStatus.textContent = '';
  cancelarEdicion();
  toast(id ? 'Invitado actualizado' : 'Invitado agregado');
});

$('inv-cancel').addEventListener('click', cancelarEdicion);

function cancelarEdicion() {
  invForm.reset();
  $('inv-id').value = '';
  $('inv-adultos').value = 2;
  $('inv-ninos').value = 0;
  $('inv-form-title').textContent = 'Agregar invitado';
  $('inv-submit').querySelector('span').textContent = 'Guardar invitado';
  $('inv-cancel').style.display = 'none';
}

function editarInvitado(inv) {
  $('inv-id').value = inv.id;
  $('inv-nombre').value = inv.nombre;
  $('inv-telefono').value = inv.telefono || '';
  $('inv-adultos').value = inv.maxAdultos ?? 0;
  $('inv-ninos').value = inv.maxNinos ?? 0;
  $('inv-notas').value = inv.notas || '';
  $('inv-apellido').value = inv.apellido || '';
  $('inv-form-title').textContent = 'Editar invitado';
  $('inv-submit').querySelector('span').textContent = 'Guardar cambios';
  $('inv-cancel').style.display = '';
  document.querySelector('.tab[data-tab="invitados"]').click();
  invForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function eliminarInvitado(inv) {
  if (!confirm(`¿Eliminar a "${inv.nombre}"? Su enlace dejará de funcionar.`)) return;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'invitados', inv.id));
    if (inv.codigo) batch.delete(doc(db, 'enlaces', inv.codigo));
    await batch.commit();
    toast('Invitado eliminado');
  } catch (err) {
    console.error(err);
    toast('No se pudo eliminar');
  }
}

$('inv-buscar').addEventListener('input', renderInvitados);
$('inv-filtro').addEventListener('change', renderInvitados);

const ETIQUETA = {
  confirmo: ['Confirmó', 'badge--ok'],
  no_asiste: ['No asistirá', 'badge--no'],
  sin_respuesta: ['Sin respuesta', 'badge--pending']
};

function badge(estado) {
  const [texto, clase] = ETIQUETA[estado];
  return `<span class="badge ${clase}">${texto}</span>`;
}

function renderInvitados() {
  const tbody = $('inv-tbody');
  const q = $('inv-buscar').value.trim().toLowerCase();
  const filtro = $('inv-filtro').value;

  const lista = state.invitados.filter((inv) => {
    if (q && !`${inv.nombre} ${inv.telefono || ''} ${inv.notas || ''}`.toLowerCase().includes(q)) return false;
    if (filtro === 'sin_telefono') return !telefonoWa(inv.telefono);
    if (filtro !== 'todos') return estadoDe(inv) === filtro;
    return true;
  });

  tbody.innerHTML = '';
  if (!lista.length) {
    const msg = state.invitados.length
      ? 'Ningún invitado coincide.'
      : 'Aún no hay invitados. Agrega el primero con el formulario.';
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${msg}</td></tr>`;
    return;
  }

  for (const inv of lista) {
    const estado = estadoDe(inv);
    const r = respuestaDe(inv.id);
    const mesa = state.mesas.find((m) => m.id === inv.mesaId);
    const mesaNinos = state.mesas.find((m) => m.id === inv.mesaNinosId);
    // Si los niños se sientan en otra mesa, se indica debajo
    const ninosAparte = ocupaDe(inv).ninos > 0 && (mesa || mesaNinos) && mesaNinos !== mesa
      ? `<span class="sub">Niños: ${mesaNinos ? esc(mesaNinos.nombre) : 'sin mesa'}</span>` : '';
    const gruposAparte = partesDe(inv).grupos.map((g) => {
      const m = state.mesas.find((x) => x.id === g.mesaId);
      return `<span class="sub">${esc(g.nombre || 'Grupo')} (${g.n}): ${m ? esc(m.nombre) : 'sin mesa'}</span>`;
    }).join('');
    const confirmoDistinto = estado === 'confirmo' && r.cantidadPases !== pasesDe(inv);
    const tr = document.createElement('tr');
    // Las clases c-* ubican cada celda cuando la tabla se ve como tarjetas (celular)
    tr.innerHTML = `
      <td class="c-guest">
        <div class="guest">
          <span class="avatar avatar--${tonoAvatar(inv.nombre)}">${esc(iniciales(inv.nombre))}</span>
          <div>
            <strong>${esc(inv.nombre)}</strong>
            ${inv.notas ? `<span class="sub">${esc(inv.notas)}</span>` : ''}
          </div>
        </div>
      </td>
      <td class="c-tel ${inv.telefono ? '' : 'is-vacio'}"><span class="solo-cel">${ICONO.telefono}</span>${esc(inv.telefono || '') || '<span class="sub">—</span>'}</td>
      <td class="c-pases"><span class="solo-cel">${ICONO.personas}</span><span class="pases-n">${pasesDe(inv)}</span><span class="sub">${pasesTxt(inv)}</span>${confirmoDistinto ? `<span class="sub">confirmó ${r.cantidadPases}</span>` : ''}</td>
      <td class="c-estado">${badge(estado)}</td>
      <td class="c-mesa ${mesa || mesaNinos ? '' : 'is-vacio'}"><span class="solo-cel">${ICONO.mesa}</span>${mesa ? `<span>${esc(mesa.nombre)}</span>` : '<span class="sub">—</span>'}${ninosAparte}${gruposAparte}</td>
      <td class="c-enlace nowrap">
        <button class="btn-mini" data-act="copiar" title="Copiar enlace">${ICONO.enlace}<span>Copiar<span class="solo-pc"> enlace</span></span></button>
        <a class="btn-mini btn-mini--wa" href="${urlWa(inv)}" target="_blank" rel="noopener">${ICONO.whatsapp}<span>WhatsApp</span></a>
      </td>
      <td class="c-acc nowrap">
        <button class="btn-icon" data-act="editar" title="Editar" aria-label="Editar a ${esc(inv.nombre)}">${ICONO.editar}</button>
        <button class="btn-icon btn-icon--danger" data-act="eliminar" title="Eliminar" aria-label="Eliminar a ${esc(inv.nombre)}">${ICONO.borrar}</button>
      </td>
    `;
    tr.querySelector('[data-act="copiar"]').addEventListener('click', () => copiar(enlaceDe(inv)));
    tr.querySelector('[data-act="editar"]').addEventListener('click', () => editarInvitado(inv));
    tr.querySelector('[data-act="eliminar"]').addEventListener('click', () => eliminarInvitado(inv));
    tbody.appendChild(tr);
  }
}

// =====================================================================
// PARTE 2 · ASISTENCIA
// =====================================================================
function renderAsistencia() {
  const grupos = { confirmo: [], no_asiste: [], sin_respuesta: [] };
  for (const inv of state.invitados) grupos[estadoDe(inv)].push(inv);

  const pasesInvitados = state.invitados.reduce((s, i) => s + pasesDe(i), 0);
  const personasConfirmadas = grupos.confirmo.reduce((s, i) => s + pasesOcupados(i), 0);
  const ninosConfirmados = grupos.confirmo.reduce((s, i) => s + ocupaDe(i).ninos, 0);
  const pasesPendientes = grupos.sin_respuesta.reduce((s, i) => s + pasesDe(i), 0);
  const sinEnlace = state.rsvps
    .filter((r) => !r.invitadoId && r.asiste !== false)
    .reduce((s, r) => s + (Number(r.cantidadPases) || 0), 0);

  $('stat-grid').innerHTML = [
    stat('Personas en total', personasConfirmadas + pasesPendientes, `${personasConfirmadas} confirmadas + ${pasesPendientes} sin responder`),
    stat('Invitaciones', state.invitados.length, `${pasesInvitados} pases enviados`),
    stat('Confirmaron', grupos.confirmo.length,
      `${personasConfirmadas} personas${ninosConfirmados ? ` · ${ninosConfirmados} ${ninosConfirmados === 1 ? 'niño' : 'niños'}` : ''}`, 'ok'),
    stat('No asistirán', grupos.no_asiste.length, '', 'no'),
    stat('Sin respuesta', grupos.sin_respuesta.length, `${pasesPendientes} pases por confirmar`, 'pending'),
    sinEnlace ? stat('Sin enlace', sinEnlace, 'personas que confirmaron sin enlace personal') : ''
  ].join('');

  $('count-confirmo').textContent = grupos.confirmo.length;
  $('count-no').textContent = grupos.no_asiste.length;
  $('count-pendiente').textContent = grupos.sin_respuesta.length;

  $('list-confirmo').innerHTML = grupos.confirmo.map((inv) => {
    const r = respuestaDe(inv.id);
    const { adultos, ninos } = ocupaDe(inv);
    return `<li>
      <div class="person">
        <strong>${esc(inv.nombre)}</strong>
        <span class="sub">${ninos ? personasTxt(adultos, ninos) : `${adultos} ${adultos === 1 ? 'persona' : 'personas'}`} · ${esc(r.nombresAsistentes || '')}</span>
        ${r.mensaje ? `<span class="sub quote-mini">“${esc(r.mensaje)}”</span>` : ''}
      </div>
    </li>`;
  }).join('') || '<li class="empty">Nadie ha confirmado todavía.</li>';

  $('list-no').innerHTML = grupos.no_asiste.map((inv) => {
    const r = respuestaDe(inv.id);
    return `<li>
      <div class="person">
        <strong>${esc(inv.nombre)}</strong>
        ${r.mensaje ? `<span class="sub quote-mini">“${esc(r.mensaje)}”</span>` : ''}
      </div>
    </li>`;
  }).join('') || '<li class="empty">Nadie ha declinado.</li>';

  $('list-pendiente').innerHTML = grupos.sin_respuesta.map((inv) => `<li>
      <div class="person">
        <strong>${esc(inv.nombre)}</strong>
        <span class="sub">${pasesTxt(inv)}</span>
      </div>
      <a class="btn-mini btn-mini--wa" href="${urlWa(inv)}" target="_blank" rel="noopener" title="Recordar por WhatsApp">${ICONO.whatsapp}<span>Recordar</span></a>
    </li>`).join('') || '<li class="empty">¡Todos respondieron!</li>';
}

function stat(titulo, valor, detalle, tono) {
  return `<div class="stat ${tono ? `stat--${tono}` : ''}">
    <span class="stat__label">${titulo}</span>
    <span class="stat__value">${valor}</span>
    <span class="stat__detail">${detalle}</span>
  </div>`;
}

// =====================================================================
// PARTE 3 · MESAS (plano del salón: mesas e invitados arrastrables)
// =====================================================================
const plano = $('plano');
let mesaSeleccionada = null;   // id de la mesa abierta en el panel lateral
let arrastre = null;           // estado del arrastre en curso (mesa o invitado)
let renderPendiente = false;   // si llegan datos mientras se arrastra, se dibuja al soltar
let porSentar = null;          // { id, parte } tocado en la lista: el siguiente toque en una mesa lo sienta
let grupoSinMesa = 'adultos';  // apartado abierto en "Sin mesa": 'adultos' o 'ninos'

// El plano es cuadrado y todo lo de adentro se mide en cqw (1% de su ancho),
// así las mesas y sillas crecen o se achican juntas con el zoom.
// Casillas de una cuadrícula de 6 x 5 (en % del plano) para las mesas nuevas
function casilla(i) {
  const col = i % 6;
  const fila = Math.floor(i / 6) % 5;
  const capa = Math.floor(i / 30); // pasadas las 30 mesas, se corren un poco
  return { x: 10 + col * 16 + capa * 3, y: 14 + fila * 16 + capa * 3 };
}

// Primera casilla sin una mesa cerca
function posicionLibre() {
  for (let i = 0; i < 60; i++) {
    const p = casilla(i);
    if (!state.mesas.some((m) => m.x != null && Math.hypot(m.x - p.x, m.y - p.y) < 9)) return p;
  }
  return casilla(state.mesas.length);
}

// ---- Zoom del plano ----
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];
let zoom = 1;
try { zoom = Number(localStorage.getItem('plano_zoom')) || 1; } catch (e) { /* sin almacenamiento */ }
if (!ZOOMS.includes(zoom)) zoom = 1;

function aplicarZoom() {
  plano.style.setProperty('--zoom', zoom);
  $('zoom-valor').textContent = `${Math.round(zoom * 100)}%`;
  $('zoom-menos').disabled = zoom === ZOOMS[0];
  $('zoom-mas').disabled = zoom === ZOOMS[ZOOMS.length - 1];
  try { localStorage.setItem('plano_zoom', zoom); } catch (e) { /* sin almacenamiento */ }
}
$('zoom-menos').addEventListener('click', () => { zoom = ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)]; aplicarZoom(); });
$('zoom-mas').addEventListener('click', () => { zoom = ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)]; aplicarZoom(); });
aplicarZoom();

$('mesa-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nombre = $('mesa-nombre').value.trim();
  const capacidad = Number($('mesa-capacidad').value) || 10;
  const forma = $('mesa-forma').value;
  const paraNinos = $('mesa-ninos').checked;
  if (!nombre) return;
  const orden = state.mesas.length ? Math.max(...state.mesas.map((m) => m.orden || 0)) + 1 : 1;
  const pos = posicionLibre();
  try {
    await addDoc(collection(db, 'mesas'), {
      nombre, capacidad, forma, paraNinos, orden, x: pos.x, y: pos.y, creadoEn: serverTimestamp()
    });
  } catch (err) {
    console.error(err);
    $('mesa-status').textContent = 'No se pudo crear la mesa.';
    $('mesa-status').className = 'form-status form-status--error';
    return;
  }
  $('mesa-status').textContent = '';
  $('mesa-form').reset();
  $('mesa-capacidad').value = 10;
  toast(paraNinos ? 'Mesa de niños agregada al plano' : 'Mesa agregada al plano');
});

// parte: 'adultos' (el invitado y sus acompañantes) o 'ninos' (sus niños, que
// pueden ir a otra mesa, por ejemplo una mesa de niños)
async function asignarMesa(invitadoId, mesaId, parte = 'adultos') {
  const inv = state.invitados.find((i) => i.id === invitadoId);
  if (!inv) return;
  let cambios;
  let quien = inv.nombre;
  if (esGrupo(parte)) {
    // Un grupo separado de la invitación (ej. los hijos): su mesa va dentro de inv.grupos
    const grupos = Array.isArray(inv.grupos) ? inv.grupos : [];
    const g = grupos.find((x) => `g:${x.id}` === parte);
    if (!g || (g.mesaId || null) === (mesaId || null)) return;
    cambios = { grupos: grupos.map((x) => (x === g ? { ...x, mesaId: mesaId || null } : x)) };
    quien = `${g.nombre || 'Grupo'} de ${inv.nombre}`;
  } else {
    const campo = parte === 'ninos' ? 'mesaNinosId' : 'mesaId';
    if ((inv[campo] || null) === (mesaId || null)) return;
    cambios = { [campo]: mesaId || null };
    if (parte === 'ninos') quien = `Niños de ${inv.nombre}`;
  }
  try {
    await updateDoc(doc(db, 'invitados', invitadoId), cambios);
    const mesa = state.mesas.find((m) => m.id === mesaId);
    toast(mesa ? `${quien} → ${mesa.nombre}` : `${quien}: sin mesa`);
  } catch (err) {
    console.error(err);
    toast('No se pudo asignar');
  }
}

async function moverMesa(mesaId, x, y) {
  try {
    await updateDoc(doc(db, 'mesas', mesaId), { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar la posición');
  }
}

async function eliminarMesa(mesa) {
  const conGrupoAqui = (i) => Array.isArray(i.grupos) && i.grupos.some((g) => g.mesaId === mesa.id);
  const enMesa = state.invitados.filter((i) => i.mesaId === mesa.id || i.mesaNinosId === mesa.id || conGrupoAqui(i));
  const aviso = enMesa.length ? ` Sus ${enMesa.length} invitado(s) quedarán sin mesa.` : '';
  if (!confirm(`¿Eliminar "${mesa.nombre}"?${aviso}`)) return;
  try {
    const batch = writeBatch(db);
    enMesa.forEach((inv) => {
      const cambios = {};
      if (inv.mesaId === mesa.id) cambios.mesaId = null;
      if (inv.mesaNinosId === mesa.id) cambios.mesaNinosId = null;
      if (conGrupoAqui(inv)) cambios.grupos = inv.grupos.map((g) => (g.mesaId === mesa.id ? { ...g, mesaId: null } : g));
      batch.update(doc(db, 'invitados', inv.id), cambios);
    });
    batch.delete(doc(db, 'mesas', mesa.id));
    await batch.commit();
    if (mesaSeleccionada === mesa.id) seleccionarMesa(null);
    toast('Mesa eliminada');
  } catch (err) {
    console.error(err);
    toast('No se pudo eliminar');
  }
}

// ---- Panel lateral de la mesa seleccionada ----
$('detalle-cerrar').addEventListener('click', () => seleccionarMesa(null));
$('detalle-eliminar').addEventListener('click', () => {
  const mesa = state.mesas.find((m) => m.id === mesaSeleccionada);
  if (mesa) eliminarMesa(mesa);
});
$('detalle-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!mesaSeleccionada) return;
  try {
    await updateDoc(doc(db, 'mesas', mesaSeleccionada), {
      nombre: $('detalle-nombre').value.trim() || 'Mesa',
      capacidad: Number($('detalle-capacidad').value) || 10,
      forma: $('detalle-forma').value,
      paraNinos: $('detalle-ninos').checked
    });
    toast('Mesa actualizada');
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar');
  }
});
$('detalle-add').addEventListener('change', (e) => {
  const [id, parte] = e.target.value.split('|');
  if (id && mesaSeleccionada) asignarMesa(id, mesaSeleccionada, parte);
  e.target.value = '';
});

// ---- Lista "Sin mesa": apartados, búsqueda y filtro ----
$('sin-mesa-buscar').addEventListener('input', renderMesas);
$('sin-mesa-estado').addEventListener('change', renderMesas);
document.querySelectorAll('.segmento__btn').forEach((b) => b.addEventListener('click', () => {
  grupoSinMesa = b.dataset.grupo;
  $('list-sin-mesa').scrollTop = 0;
  renderMesas();
}));

// ---- Tocar para sentar (cómodo en el celular, donde arrastrar es difícil) ----
function elegirParaSentar(id, parte) {
  porSentar = porSentar && porSentar.id === id && porSentar.parte === parte ? null : { id, parte };
  if (porSentar && window.matchMedia('(max-width: 760px)').matches) {
    // En el celular el plano queda arriba de la lista: se sube hasta él
    plano.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  renderMesas();
}
function cancelarSentar() {
  if (!porSentar) return;
  porSentar = null;
  renderMesas();
}
$('sentar-cancelar').addEventListener('click', cancelarSentar);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancelarSentar(); });

function seleccionarMesa(id) {
  mesaSeleccionada = id;
  renderMesas();
}

// En el plano cada invitado ocupa hasta dos lugares: sus adultos (mesaId) y sus
// niños (mesaNinosId), para poder llevar a los niños a una mesa de niños.
// Los que dijeron que no, no ocupan lugar (ocupaDe les da 0).
function lugaresDe(inv) {
  const { resto, grupos, ninos } = partesDe(inv);
  const lista = [];
  // nombre: lo que se lee en la ficha. Con la lista final cada invitación viene repartida en
  // sus personas o parejas (grupos con suelto: true), y cada una se sienta por su cuenta.
  const principal = (grupos.length && inv.principalNombre) || inv.nombre;
  if (resto) lista.push({ inv, parte: 'adultos', n: resto, mesaId: inv.mesaId || null, nombre: principal });
  grupos.forEach((g) => lista.push({ inv, parte: `g:${g.id}`, n: g.n, mesaId: g.mesaId || null, etiqueta: g.nombre || 'Grupo', suelto: !!g.suelto, nombre: g.suelto ? (g.nombre || inv.nombre) : inv.nombre }));
  if (ninos) lista.push({ inv, parte: 'ninos', n: ninos, mesaId: inv.mesaNinosId || null, nombre: inv.nombre });
  return lista;
}

// Una invitación se puede repartir: parte de sus adultos (ej. los hijos jóvenes)
// se sienta en otra mesa. Se guarda en inv.grupos = [{ id, n, nombre, mesaId }].
// Si confirmaron menos personas, los grupos se achican y siempre queda al menos
// una persona en la mesa principal.
const esGrupo = (parte) => String(parte).startsWith('g:');

function partesDe(inv) {
  const { adultos, ninos } = ocupaDe(inv);
  let resto = adultos;
  const grupos = [];
  for (const g of Array.isArray(inv.grupos) ? inv.grupos : []) {
    const n = Math.min(Math.max(0, Math.floor(Number(g.n) || 0)), resto - 1);
    if (n > 0) { grupos.push({ ...g, n }); resto -= n; }
  }
  return { resto, grupos, ninos, adultos };
}

// "Niños de X", "Hijos de X" o solo "X": a quién corresponde un lugar
function quienEs(l) {
  if (l.parte === 'ninos') return `Niños de ${l.inv.nombre}`;
  if (esGrupo(l.parte) && !l.suelto) return `${l.etiqueta} de ${l.inv.nombre}`;
  return l.nombre === l.inv.nombre ? l.nombre : `${l.nombre} (${l.inv.nombre})`;
}

// Apartado de la lista "Sin mesa": los grupos separados van con las personas
const tipoDe = (l) => (l.parte === 'ninos' ? 'ninos' : 'adultos');

function lugares() {
  // Si su mesa ya no existe, el lugar vuelve a "Sin mesa"
  const mesas = new Set(state.mesas.map((m) => m.id));
  return state.invitados.flatMap(lugaresDe).map((l) => (mesas.has(l.mesaId) ? l : { ...l, mesaId: null }));
}

function ocupacionDe(mesa, todos) {
  const gente = todos.filter((l) => l.mesaId === mesa.id);
  const usadas = gente.reduce((s, l) => s + l.n, 0);
  const ninos = gente.filter((l) => l.parte === 'ninos').reduce((s, l) => s + l.n, 0);
  return { gente, usadas, ninos, libres: (Number(mesa.capacidad) || 0) - usadas };
}

// "3 niños" / "2 personas"
function cuantos(l) {
  if (l.parte === 'ninos') return `${l.n} ${l.n === 1 ? 'niño' : 'niños'}`;
  return `${l.n} ${l.n === 1 ? 'persona' : 'personas'}`;
}

function chipHtml(l) {
  const estado = estadoDe(l.inv);
  const ninos = l.parte === 'ninos';
  const elegido = porSentar && porSentar.id === l.inv.id && porSentar.parte === l.parte;
  return `<span class="chip chip--${estado === 'confirmo' ? 'ok' : 'pending'}${ninos ? ' chip--ninos' : ''}${elegido ? ' chip--elegido' : ''}"
      data-inv="${l.inv.id}" data-parte="${l.parte}" title="${esc(quienEs(l))} · ${cuantos(l)} · ${ETIQUETA[estado][0]}">
      ${ninos ? `<span class="chip__ico">${ICONO.nino}</span>` : ''}<span class="chip__nombre">${esGrupo(l.parte) && !l.suelto ? `<em class="chip__grupo">${esc(l.etiqueta)}</em> ` : ''}${esc(l.nombre)}</span><span class="chip__n">${l.n}</span>
    </span>`;
}

// ---- Sillas alrededor de cada mesa ----
// Posiciones en cqw desde el centro de la mesa; t = tamaño de la silla.
const MESA_REDONDA = 10;                  // diámetro
const MESA_RECT = { ancho: 17, alto: 6.5 };
const SILLA = 2.5;
const SEPARACION = 0.45;                  // entre la mesa y las sillas

function sillasRedonda(n) {
  let t = SILLA;
  let r = MESA_REDONDA / 2 + t / 2 + SEPARACION;
  const cabe = (2 * Math.PI * r) / n / 1.15; // si son muchas, se achican para no montarse
  if (cabe < t) { t = cabe; r = MESA_REDONDA / 2 + t / 2 + SEPARACION; }
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; // desde arriba, en el sentido del reloj
    return { x: r * Math.cos(a), y: r * Math.sin(a), t };
  });
}

function sillasRect(n) {
  // Arriba de izquierda a derecha y abajo de derecha a izquierda (sentido del
  // reloj), así una familia queda junta aunque dé la vuelta a la esquina
  const arriba = Math.ceil(n / 2);
  const abajo = n - arriba;
  const paso = MESA_RECT.ancho / arriba;
  const t = Math.min(SILLA, paso / 1.15);
  const dy = MESA_RECT.alto / 2 + t / 2 + SEPARACION;
  const lista = [];
  for (let i = 0; i < arriba; i++) lista.push({ x: -MESA_RECT.ancho / 2 + paso * (i + 0.5), y: -dy, t });
  const pasoAbajo = abajo ? MESA_RECT.ancho / abajo : 0;
  for (let i = abajo - 1; i >= 0; i--) lista.push({ x: -MESA_RECT.ancho / 2 + pasoAbajo * (i + 0.5), y: dy, t });
  return lista;
}

function sillasHtml(mesa, gente) {
  const capacidad = Math.max(1, Number(mesa.capacidad) || 0);
  const ocupadas = [];
  gente.forEach((l) => { for (let i = 0; i < l.n; i++) ocupadas.push({ l, primera: i === 0 }); });
  const total = Math.max(capacidad, ocupadas.length); // las de más se dibujan en rojo
  const pos = mesa.forma === 'rect' ? sillasRect(total) : sillasRedonda(total);
  const f = (v) => v.toFixed(2);
  return pos.map((p, i) => {
    const estilo = `left:calc(50% + ${f(p.x)}cqw);top:calc(50% + ${f(p.y)}cqw);--t:${f(p.t)}cqw`;
    const s = ocupadas[i];
    if (!s) return `<span class="silla" style="${estilo}"></span>`;
    const { l } = s;
    const clases = ['silla', 'silla--ocupada'];
    if (l.parte === 'ninos') clases.push('silla--nino');
    if (estadoDe(l.inv) !== 'confirmo') clases.push('silla--pend');
    if (i >= capacidad) clases.push('silla--extra');
    if (s.primera) clases.push('silla--primera');
    const titulo = `${esc(quienEs(l))} · ${cuantos(l)}`;
    // Las iniciales van en la primera silla de cada invitado
    return `<span class="${clases.join(' ')}" style="${estilo}" data-inv="${l.inv.id}" data-parte="${l.parte}" title="${titulo}">${s.primera ? esc(iniciales(l.nombre)) : ''}</span>`;
  }).join('');
}

// Primera letra sin acento, para agrupar la lista por abecedario
function letraDe(nombre) {
  const c = String(nombre || '').trim().charAt(0).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  return /[A-ZÑ]/.test(c) ? c : '#';
}

function renderMesas() {
  if (arrastre) { renderPendiente = true; return; }

  const todos = lugares();
  const sinMesa = todos.filter((l) => !l.mesaId);
  if (porSentar && !todos.some((l) => l.inv.id === porSentar.id && l.parte === porSentar.parte)) porSentar = null;
  const totalSillas = state.mesas.reduce((s, m) => s + (Number(m.capacidad) || 0), 0);
  const ocupadas = todos.filter((l) => l.mesaId).reduce((s, l) => s + l.n, 0);
  const suma = (lista) => lista.reduce((s, l) => s + l.n, 0);
  const porSentarTotal = suma(sinMesa);
  const ninosPorSentar = suma(sinMesa.filter((l) => l.parte === 'ninos'));
  $('mesa-resumen').textContent =
    `${suma(todos)} personas · ${state.mesas.length} mesas · ${ocupadas} / ${totalSillas} sillas · ${porSentarTotal} personas sin mesa`
    + (ninosPorSentar ? ` (${ninosPorSentar} ${ninosPorSentar === 1 ? 'niño' : 'niños'})` : '');

  // ---- Plano ----
  plano.classList.toggle('plano--eligiendo', !!porSentar);
  plano.querySelectorAll('.plano-mesa, .plano__vacio').forEach((el) => el.remove());
  if (!state.mesas.length) {
    const vacio = document.createElement('p');
    vacio.className = 'plano__vacio';
    vacio.textContent = 'Agrega la primera mesa con el formulario de arriba y arrástrala a su lugar.';
    plano.appendChild(vacio);
  }

  state.mesas.forEach((mesa, idx) => {
    const { gente, usadas, libres } = ocupacionDe(mesa, todos);
    const pos = (mesa.x == null || mesa.y == null) ? casilla(idx) : { x: mesa.x, y: mesa.y };
    const el = document.createElement('div');
    el.className = `plano-mesa plano-mesa--${mesa.forma === 'rect' ? 'rect' : 'redonda'}`;
    if (mesa.paraNinos) el.classList.add('plano-mesa--ninos');
    if (libres < 0) el.classList.add('plano-mesa--over');
    else if (libres === 0) el.classList.add('plano-mesa--full');
    if (mesa.id === mesaSeleccionada) el.classList.add('plano-mesa--sel');
    el.dataset.mesa = mesa.id;
    el.style.left = `${pos.x}%`;
    el.style.top = `${pos.y}%`;
    el.innerHTML = `
      <div class="plano-mesa__nombre">${mesa.paraNinos ? ICONO.nino : ''}${esc(mesa.nombre)}</div>
      <div class="plano-mesa__cupo">${usadas}<span>/${mesa.capacidad}</span></div>
      ${sillasHtml(mesa, gente)}
    `;
    plano.appendChild(el);
  });

  // ---- Lista "Sin mesa" ----
  const q = sinAcentos($('sin-mesa-buscar').value.trim().toLowerCase());
  const estadoFiltro = $('sin-mesa-estado').value;
  const visibles = sinMesa
    .filter((l) => !q || sinAcentos(`${l.nombre} ${l.inv.nombre}`.toLowerCase()).includes(q))
    .filter((l) => !estadoFiltro || estadoDe(l.inv) === estadoFiltro);
  const deGrupo = (g) => visibles.filter((l) => tipoDe(l) === g);
  // Los contadores van en personas (una ficha puede ser una pareja o una familia)
  $('count-sin-mesa').textContent = suma(sinMesa);
  $('seg-adultos').textContent = suma(deGrupo('adultos'));
  $('seg-ninos').textContent = suma(deGrupo('ninos'));
  document.querySelectorAll('.segmento__btn').forEach((b) => {
    const activo = b.dataset.grupo === grupoSinMesa;
    b.classList.toggle('is-activo', activo);
    b.setAttribute('aria-selected', activo);
  });

  const delGrupo = sinMesa.filter((l) => tipoDe(l) === grupoSinMesa);
  const personas = suma(delGrupo);
  $('sin-mesa-resumen').textContent = !delGrupo.length ? ''
    : grupoSinMesa === 'ninos'
      ? `${personas} ${personas === 1 ? 'niño' : 'niños'} de ${delGrupo.length} ${delGrupo.length === 1 ? 'familia' : 'familias'} por sentar`
      : `${personas} ${personas === 1 ? 'persona' : 'personas'} por sentar, en ${delGrupo.length} ${delGrupo.length === 1 ? 'ficha' : 'fichas'} (el número de cada ficha son sus asientos)`;

  // Por abecedario, con la letra como separador
  const lista = deGrupo(grupoSinMesa).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  let letra = '';
  const html = lista.map((l) => {
    const nueva = letraDe(l.nombre);
    const separador = nueva !== letra ? `<p class="sin-mesa__letra">${nueva}</p>` : '';
    letra = nueva;
    return separador + chipHtml(l);
  }).join('');
  const vacio = delGrupo.length
    ? 'Nadie coincide con la búsqueda.'
    : grupoSinMesa === 'ninos' ? 'No hay niños por sentar.' : '¡Todos tienen mesa!';
  $('list-sin-mesa').innerHTML = html || `<p class="empty">${vacio}</p>`;

  // ---- Aviso de "toca la mesa" ----
  const elegido = porSentar && todos.find((l) => l.inv.id === porSentar.id && l.parte === porSentar.parte);
  $('sentar-aviso').hidden = !elegido;
  if (elegido) {
    $('sentar-texto').innerHTML = `Toca la mesa para <strong>${esc(quienEs(elegido))}</strong> (${cuantos(elegido)})`;
  }

  // ---- Panel de detalle ----
  const detalle = $('mesa-detalle');
  const mesa = state.mesas.find((m) => m.id === mesaSeleccionada);
  if (!mesa) {
    detalle.hidden = true;
    mesaSeleccionada = null;
    return;
  }
  detalle.hidden = false;
  const { gente, usadas, ninos, libres } = ocupacionDe(mesa, todos);
  if (document.activeElement !== $('detalle-nombre')) $('detalle-nombre').value = mesa.nombre;
  if (document.activeElement !== $('detalle-capacidad')) $('detalle-capacidad').value = mesa.capacidad;
  $('detalle-forma').value = mesa.forma === 'rect' ? 'rect' : 'redonda';
  $('detalle-ninos').checked = !!mesa.paraNinos;
  // En una mesa mezclada se aclara cuántos son adultos y cuántos niños
  const mezcla = ninos && ninos < usadas ? ` · ${personasTxt(usadas - ninos, ninos)}` : '';
  $('detalle-ocupacion').textContent = (libres < 0
    ? `${usadas} de ${mesa.capacidad} sillas · ¡${-libres} de más!`
    : `${usadas} de ${mesa.capacidad} sillas · ${libres} libres`) + mezcla;
  $('detalle-lista').innerHTML = gente.map((l) => `<li>
      <div class="person">
        <strong>${l.parte === 'ninos' ? `<span class="ico-nino">${ICONO.nino}</span>` : ''}${esc(quienEs(l))}</strong>
        <span class="sub">${cuantos(l)} · ${ETIQUETA[estadoDe(l.inv)][0]}</span>
      </div>
      ${l.parte === 'adultos' && l.n > 1 ? `<button type="button" class="btn-mini" data-separar="${l.inv.id}" title="Sentar a algunos de esta invitación en otra mesa">Separar</button>` : ''}
      <button type="button" class="btn-x" data-quitar="${l.inv.id}" data-parte="${l.parte}" title="Quitar de la mesa">×</button>
    </li>`).join('') || '<li class="empty">Mesa vacía</li>';
  $('detalle-lista').querySelectorAll('[data-quitar]').forEach((b) =>
    b.addEventListener('click', () => asignarMesa(b.dataset.quitar, null, b.dataset.parte))
  );
  $('detalle-lista').querySelectorAll('[data-separar]').forEach((b) =>
    b.addEventListener('click', () => abrirSeparar(state.invitados.find((i) => i.id === b.dataset.separar)))
  );

  // Para sentar: en una mesa de niños aparecen primero los niños
  const opcion = (l) => `<option value="${l.inv.id}|${l.parte}">${esc(quienEs(l))} (${cuantos(l)})</option>`;
  const grupo = (titulo, parte) => {
    const deEste = sinMesa.filter((l) => tipoDe(l) === parte).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return deEste.length ? `<optgroup label="${titulo}">${deEste.map(opcion).join('')}</optgroup>` : '';
  };
  const grupos = [grupo('Adultos', 'adultos'), grupo('Niños', 'ninos')];
  if (mesa.paraNinos) grupos.reverse();
  $('detalle-add').innerHTML = `<option value="">+ Sentar ${mesa.paraNinos ? 'niños' : 'invitado'}…</option>` + grupos.join('');
}

// ---- Arrastrar y soltar (funciona con mouse y con el dedo) ----
// Se arrastran las fichas de la lista, las sillas ocupadas (a otra mesa) y las mesas.
document.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  const ficha = e.target.closest('.chip[data-inv], .silla[data-inv]');
  const mesaEl = e.target.closest('.plano-mesa');
  if (!ficha && !mesaEl) return;
  if (ficha && !ficha.closest('#tab-mesas')) return;

  if (ficha) {
    arrastre = {
      tipo: 'invitado', id: ficha.dataset.inv, parte: ficha.dataset.parte,
      enMesa: mesaEl ? mesaEl.dataset.mesa : null,
      x0: e.clientX, y0: e.clientY, movido: false, ghost: null
    };
  } else {
    const rect = plano.getBoundingClientRect();
    arrastre = {
      tipo: 'mesa', id: mesaEl.dataset.mesa, el: mesaEl, rect,
      x0: e.clientX, y0: e.clientY, movido: false,
      x: parseFloat(mesaEl.style.left), y: parseFloat(mesaEl.style.top)
    };
  }
  e.preventDefault();
});

function marcarOrigen(a, si) {
  document.querySelectorAll(`#tab-mesas [data-inv="${a.id}"][data-parte="${a.parte}"]`)
    .forEach((el) => el.classList.toggle('is-origen', si));
}

document.addEventListener('pointermove', (e) => {
  if (!arrastre) return;
  const dx = e.clientX - arrastre.x0;
  const dy = e.clientY - arrastre.y0;
  if (!arrastre.movido && Math.hypot(dx, dy) < 5) return;
  arrastre.movido = true;

  if (arrastre.tipo === 'mesa') {
    const { rect } = arrastre;
    arrastre.x = Math.min(96, Math.max(4, ((e.clientX - rect.left) / rect.width) * 100));
    arrastre.y = Math.min(96, Math.max(4, ((e.clientY - rect.top) / rect.height) * 100));
    arrastre.el.style.left = `${arrastre.x}%`;
    arrastre.el.style.top = `${arrastre.y}%`;
    arrastre.el.classList.add('plano-mesa--dragging');
    return;
  }

  if (!arrastre.ghost) {
    // Lo que se ve bajo el dedo es la ficha completa, también si se tomó una silla
    const l = lugares().find((x) => x.inv.id === arrastre.id && x.parte === arrastre.parte);
    if (!l) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = chipHtml(l);
    const ghost = tmp.firstElementChild;
    ghost.classList.add('chip--ghost');
    document.body.appendChild(ghost);
    arrastre.ghost = ghost;
    marcarOrigen(arrastre, true);
    document.body.classList.add('is-dragging-chip');
  }
  arrastre.ghost.style.left = `${e.clientX}px`;
  arrastre.ghost.style.top = `${e.clientY}px`;

  document.querySelectorAll('.drop-hover').forEach((el) => el.classList.remove('drop-hover'));
  const destino = destinoEn(e.clientX, e.clientY);
  if (destino) destino.classList.add('drop-hover');
});

function destinoEn(x, y) {
  if (arrastre && arrastre.ghost) arrastre.ghost.style.display = 'none';
  const el = document.elementFromPoint(x, y);
  if (arrastre && arrastre.ghost) arrastre.ghost.style.display = '';
  if (!el) return null;
  return el.closest('.plano-mesa') || el.closest('#sin-mesa');
}

// e es null cuando el navegador cancela el gesto (por ejemplo, al desplazar la lista)
function terminarArrastre(e) {
  if (!arrastre) return;
  const a = arrastre;
  arrastre = null;
  document.querySelectorAll('.drop-hover').forEach((el) => el.classList.remove('drop-hover'));
  document.body.classList.remove('is-dragging-chip');

  if (a.tipo === 'mesa') {
    a.el.classList.remove('plano-mesa--dragging');
    if (a.movido) moverMesa(a.id, a.x, a.y);
    else if (e && porSentar) {
      // Toque en una mesa con un invitado elegido: se sienta ahí
      const { id, parte } = porSentar;
      porSentar = null;
      asignarMesa(id, a.id, parte);
      renderPendiente = true;
    } else if (e) seleccionarMesa(a.id === mesaSeleccionada ? null : a.id);
  } else {
    if (a.ghost) a.ghost.remove();
    marcarOrigen(a, false);
    if (a.movido && e) {
      const destino = destinoEn(e.clientX, e.clientY);
      if (destino && destino.classList.contains('plano-mesa')) asignarMesa(a.id, destino.dataset.mesa, a.parte);
      else if (destino && destino.id === 'sin-mesa') asignarMesa(a.id, null, a.parte);
    } else if (e && a.enMesa) {
      // Toque en una silla ocupada: con alguien elegido lo sienta en esa mesa; si no, abre la mesa
      if (porSentar) {
        const { id, parte } = porSentar;
        porSentar = null;
        asignarMesa(id, a.enMesa, parte);
        renderPendiente = true;
      } else seleccionarMesa(a.enMesa);
    } else if (e) {
      elegirParaSentar(a.id, a.parte);
    }
  }

  if (renderPendiente) {
    renderPendiente = false;
    render();
  }
}

document.addEventListener('pointerup', terminarArrastre);
document.addEventListener('pointercancel', () => terminarArrastre(null));

// =====================================================================
// RESPUESTAS CRUDAS DEL FORMULARIO
// =====================================================================
function renderRespuestas() {
  const tbody = $('rsvp-tbody');
  tbody.innerHTML = '';
  if (!state.rsvps.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty">Todavía no hay respuestas.</td></tr>';
    return;
  }
  for (const row of state.rsvps) {
    const inv = state.invitados.find((i) => i.id === row.invitadoId);
    const f = fechaDe(row.creadoEn);
    const fecha = f ? f.toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) : '—';
    const tr = document.createElement('tr');
    // data-label: título de cada dato cuando la tabla se apila en el celular
    tr.innerHTML = `
      <td class="nowrap" data-label="Fecha">${fecha}</td>
      <td data-label="Invitado"><strong>${inv ? esc(inv.nombre) : '<span class="sub">sin enlace</span>'}</strong></td>
      <td data-label="Asiste">${row.asiste === false ? badge('no_asiste') : badge('confirmo')}</td>
      <td data-label="Adultos">${row.pasesAdultos ?? row.cantidadPases ?? ''}</td>
      <td data-label="Niños">${row.pasesNinos ?? 0}</td>
      <td data-label="Nombres" class="${row.nombresAsistentes ? '' : 'is-vacio'}">${esc(row.nombresAsistentes || '')}</td>
      <td data-label="Mensaje" class="${row.mensaje ? '' : 'is-vacio'}">${row.mensaje ? `<span class="quote-mini">“${esc(row.mensaje)}”</span>` : ''}</td>
      <td class="c-acc"><button class="btn-icon btn-icon--danger" title="Borrar respuesta" aria-label="Borrar respuesta">${ICONO.borrar}</button></td>
    `;
    tr.querySelector('button').addEventListener('click', async () => {
      if (!confirm('¿Borrar esta respuesta?')) return;
      try {
        await deleteDoc(doc(db, 'rsvps', row.id));
      } catch (err) {
        console.error(err);
        toast('No se pudo borrar');
      }
    });
    tbody.appendChild(tr);
  }
}

// =====================================================================
// IMPORTAR CSV DE SUPABASE (migración, se usa una sola vez)
// =====================================================================
$('csv-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const estado = $('csv-status');
  estado.textContent = 'Leyendo archivo...';
  estado.className = 'form-status';

  try {
    const filas = parseCsv(await file.text());
    if (!filas.length) throw new Error('El archivo está vacío.');

    const columnas = Object.keys(filas[0]);
    const tiene = (c) => columnas.includes(c);
    if (!tiene('cantidad_pases') || !tiene('nombres_asistentes')) {
      throw new Error('No parece el CSV de la tabla rsvps de Supabase (faltan cantidad_pases / nombres_asistentes).');
    }

    const yaImportadas = new Set(state.rsvps.map((r) => r.importadoDe).filter(Boolean));
    let nuevas = 0;
    let batch = writeBatch(db);
    let enBatch = 0;

    for (const fila of filas) {
      const origen = fila.id || `${fila.creado_en}|${fila.nombres_asistentes}`;
      if (yaImportadas.has(origen)) continue;
      const f = fechaDe(fila.creado_en);
      const pasesAdultos = fila.pases_adultos !== undefined ? Number(fila.pases_adultos) || 0 : Number(fila.cantidad_pases) || 0;
      const pasesNinos = Number(fila.pases_ninos) || 0;
      batch.set(doc(collection(db, 'rsvps')), {
        pasesAdultos,
        pasesNinos,
        cantidadPases: pasesAdultos + pasesNinos,
        nombresAsistentes: fila.nombres_asistentes || '',
        mensaje: fila.mensaje || '',
        asiste: !(String(fila.asiste || 'true').toLowerCase() === 'false' || fila.asiste === 'f'),
        invitadoId: null,
        mesaAntigua: fila.mesa || '',
        importadoDe: origen,
        creadoEn: f ? Timestamp.fromDate(f) : serverTimestamp()
      });
      nuevas++;
      enBatch++;
      if (enBatch === 400) {
        await batch.commit();
        batch = writeBatch(db);
        enBatch = 0;
      }
    }
    if (enBatch) await batch.commit();

    estado.textContent = `Listo: ${nuevas} respuestas importadas (${filas.length - nuevas} ya existían).`;
    estado.className = 'form-status form-status--ok';
  } catch (err) {
    console.error(err);
    estado.textContent = `No se pudo importar: ${err.message}`;
    estado.className = 'form-status form-status--error';
  }
  e.target.value = '';
});

// =====================================================================
// IMPORTAR LISTA DE INVITADOS (Excel guardado como CSV)
// =====================================================================
// Columnas: Invitado (o Nombre), Adultos, Niños y, si hay, Teléfono/WhatsApp y Notas.
// Las demás columnas (ej. "Total personas") se ignoran. Los nombres que ya
// están en la lista se saltan, así que se puede repetir sin duplicar.
const COLUMNAS_INV = {
  nombre: ['invitado', 'invitados', 'nombre'],
  maxAdultos: ['adultos', 'pasesadultos'],
  maxNinos: ['ninos', 'pasesninos'],
  telefono: ['telefono', 'whatsapp', 'celular'],
  notas: ['notas', 'nota']
};
const sinAcentos = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const claveNombre = (n) => sinAcentos(n).replace(/\s+/g, ' ').trim();
const pasesCsv = (v) => Math.min(20, Math.max(0, Math.floor(Number(v) || 0)));

$('inv-csv-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const estado = $('inv-csv-status');
  estado.textContent = 'Leyendo archivo...';
  estado.className = 'form-status';

  try {
    const filas = parseCsv(await leerTexto(file));
    if (!filas.length) throw new Error('El archivo está vacío.');

    // Qué columna del archivo corresponde a cada dato
    const col = {};
    for (const h of Object.keys(filas[0])) {
      const k = sinAcentos(h).replace(/[^a-z]/g, '');
      for (const [campo, nombres] of Object.entries(COLUMNAS_INV)) {
        if (!col[campo] && nombres.includes(k)) col[campo] = h;
      }
    }
    if (!col.nombre || !col.maxAdultos) {
      throw new Error('El archivo necesita al menos las columnas "Invitado" y "Adultos".');
    }

    const existentes = new Set(state.invitados.map((i) => claveNombre(i.nombre)));
    const codigos = new Set(state.invitados.map((i) => i.codigo));
    const nuevos = [];
    const sinPases = [];
    let repetidos = 0;
    for (const fila of filas) {
      const nombre = String(fila[col.nombre] || '').replace(/\s+/g, ' ').trim();
      if (!nombre || claveNombre(nombre) === 'total') continue; // fila de totales de Excel
      const datos = {
        nombre,
        telefono: col.telefono ? String(fila[col.telefono] || '').trim() : '',
        maxAdultos: pasesCsv(fila[col.maxAdultos]),
        maxNinos: col.maxNinos ? pasesCsv(fila[col.maxNinos]) : 0,
        notas: col.notas ? String(fila[col.notas] || '').trim() : ''
      };
      if (datos.maxAdultos + datos.maxNinos === 0) { sinPases.push(nombre); continue; }
      if (existentes.has(claveNombre(nombre))) { repetidos++; continue; }
      existentes.add(claveNombre(nombre));
      nuevos.push(datos);
    }

    const avisoSinPases = sinPases.length ? ` Sin pases (no se cargaron): ${sinPases.join(', ')}.` : '';
    if (!nuevos.length) {
      estado.textContent = `No hay invitados nuevos (${repetidos} ya estaban en la lista).${avisoSinPases}`;
      return;
    }
    const personas = nuevos.reduce((s, d) => s + pasesDe(d), 0);
    const conTelefono = nuevos.filter((d) => telefonoWa(d.telefono)).length;
    if (!confirm(`Se agregarán ${nuevos.length} invitados (${personas} personas, ${conTelefono} con teléfono).`
      + (repetidos ? ` ${repetidos} ya estaban en la lista y se saltan.` : '') + ' ¿Continuar?')) {
      estado.textContent = 'Importación cancelada.';
      return;
    }

    estado.textContent = `Guardando ${nuevos.length} invitados...`;
    let batch = writeBatch(db);
    let enBatch = 0;
    for (const datos of nuevos) {
      let codigo = nuevoCodigo();
      while (codigos.has(codigo)) codigo = nuevoCodigo();
      codigos.add(codigo);
      const ref = doc(collection(db, 'invitados'));
      batch.set(ref, { ...datos, codigo, mesaId: null, mesaNinosId: null, creadoEn: serverTimestamp() });
      batch.set(doc(db, 'enlaces', codigo), enlacePublico(ref.id, datos));
      enBatch += 2;
      if (enBatch >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        enBatch = 0;
      }
    }
    if (enBatch) await batch.commit();

    estado.textContent = `Listo: ${nuevos.length} invitados agregados con su enlace`
      + (repetidos ? ` (${repetidos} ya existían).` : '.') + avisoSinPases;
    estado.className = 'form-status form-status--ok';
  } catch (err) {
    console.error(err);
    estado.textContent = `No se pudo importar: ${err.message}`;
    estado.className = 'form-status form-status--error';
  } finally {
    e.target.value = '';
  }
});

// Excel guarda el CSV en UTF-8 o en ANSI (Windows-1252) según la opción
// elegida: se prueban ambos para no romper tildes ni eñes.
async function leerTexto(file) {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

// CSV sencillo con soporte de comillas y saltos de línea dentro de campos.
// Acepta coma o punto y coma (Excel en español guarda con punto y coma).
function parseCsv(texto) {
  const primera = texto.split(/\r?\n/, 1)[0];
  const sep = primera.split(';').length > primera.split(',').length ? ';' : ',';
  const filas = [];
  let campo = '';
  let fila = [];
  let entreComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') entreComillas = false;
      else campo += c;
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === sep) {
      fila.push(campo); campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some((v) => v !== '')) filas.push(fila);
      fila = [];
    } else {
      campo += c;
    }
  }
  if (campo !== '' || fila.length) { fila.push(campo); if (fila.some((v) => v !== '')) filas.push(fila); }
  if (filas.length < 2) return [];
  const cab = filas[0].map((h) => h.trim().replace(/^﻿/, ''));
  return filas.slice(1).map((f) => Object.fromEntries(cab.map((h, i) => [h, f[i] ?? ''])));
}

// =====================================================================
// PARTE 4 · UBICACIÓN (avisar a cada invitado su mesa + lista en PDF A–Z)
// =====================================================================
const PLANTILLA_MESA_DEFAULT =
`¡Hola {nombre}! 💛
Ya falta muy poco para nuestra boda, el sábado 12 de diciembre. Queremos contarte que tu lugar en la recepción es: {mesa}.

¡Te esperamos!
Alondra & Julio`;

const ICONO_HECHO = svg('<path d="M20 6 9 17l-5-5"/>');

$('ubi-plantilla').value = localStorage.getItem('wa_plantilla_mesa') || PLANTILLA_MESA_DEFAULT;
$('ubi-guardar').addEventListener('click', () => {
  localStorage.setItem('wa_plantilla_mesa', $('ubi-plantilla').value);
  renderUbicacion();
  toast('Mensaje guardado');
});
$('ubi-restaurar').addEventListener('click', () => {
  localStorage.removeItem('wa_plantilla_mesa');
  $('ubi-plantilla').value = PLANTILLA_MESA_DEFAULT;
  renderUbicacion();
  toast('Mensaje restaurado');
});
$('ubi-buscar').addEventListener('input', renderUbicacion);
$('ubi-filtro').addEventListener('change', renderUbicacion);

// Apellido con el que se ordena: el escrito a mano o, si no hay, el detectado
function apellidoInv(inv) {
  return (inv.apellido || '').trim() || apellidoDe(inv.nombre);
}

// Dónde se sienta: sus adultos y, si van aparte, sus niños. firma cambia cuando
// cambia alguna de las dos mesas (para saber si el aviso enviado sigue valiendo).
function ubicacionDe(inv) {
  const { adultos, resto, ninos, grupos: partes } = partesDe(inv);
  const mesaDe = (id) => state.mesas.find((m) => m.id === id) || null;
  const mesa = adultos ? mesaDe(inv.mesaId) : null;
  const mesaNinos = ninos ? mesaDe(inv.mesaNinosId) : null;
  const grupos = partes.map((g) => ({ ...g, mesa: mesaDe(g.mesaId) }));
  // principal: la mesa que se elige en la lista (la de los adultos; si solo hay niños, la de ellos)
  const principal = adultos || !ninos ? mesa : mesaNinos;
  const ninosAparte = mesaNinos && mesaNinos !== principal ? mesaNinos.nombre : '';
  // "Mesa 3 · niños: Mesa de niños · Hijos (2): Mesa 7"
  const aparte = [];
  if (ninosAparte) aparte.push(`niños: ${ninosAparte}`);
  grupos.filter((g) => g.mesa && g.mesa !== principal).forEach((g) => aparte.push(`${g.nombre || 'Grupo'} (${g.n}): ${g.mesa.nombre}`));
  const texto = principal ? [principal.nombre, ...aparte].join(' · ') : (mesaNinos ? mesaNinos.nombre : '');
  return {
    texto, principal, ninosAparte, grupos, resto, personas: adultos + ninos,
    firma: `${mesa ? mesa.id : ''}|${mesaNinos ? mesaNinos.id : ''}` + grupos.map((g) => `|${g.id}:${g.mesa ? g.mesa.id : ''}`).join('')
  };
}

// 'sin_mesa' | 'avisado' | 'cambio' (se le avisó otra mesa) | 'sin_telefono' | 'por_avisar'
function avisoDe(inv, ubi) {
  if (!ubi.texto) return 'sin_mesa';
  if (inv.avisoMesa === ubi.firma) return 'avisado';
  if (inv.avisoMesa) return 'cambio';
  return telefonoWa(inv.telefono) ? 'por_avisar' : 'sin_telefono';
}

const ETIQUETA_AVISO = {
  sin_mesa: ['Sin mesa', 'badge--muted'],
  avisado: ['Avisado', 'badge--ok'],
  cambio: ['Cambió de mesa', 'badge--no'],
  sin_telefono: ['Sin teléfono', 'badge--muted'],
  por_avisar: ['Por avisar', 'badge--pending']
};

function urlWaMesa(inv, ubi) {
  const plantilla = localStorage.getItem('wa_plantilla_mesa') || PLANTILLA_MESA_DEFAULT;
  const texto = encodeURIComponent(plantilla.replaceAll('{nombre}', inv.nombre).replaceAll('{mesa}', ubi.texto));
  const tel = telefonoWa(inv.telefono);
  return tel ? `https://wa.me/${tel}?text=${texto}` : `https://wa.me/?text=${texto}`;
}

async function marcarAviso(inv, firma) {
  try {
    await updateDoc(doc(db, 'invitados', inv.id), { avisoMesa: firma, avisoMesaEn: firma ? serverTimestamp() : null });
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar el aviso');
  }
}

// Los que vienen (o aún no responden), ordenados por apellido
function filasUbicacion() {
  const filas = state.invitados
    .filter((inv) => estadoDe(inv) !== 'no_asiste')
    .map((inv) => {
      const ubi = ubicacionDe(inv);
      return { inv, ubi, apellido: apellidoInv(inv), nombre: inv.nombre, aviso: avisoDe(inv, ubi) };
    });
  return ordenarPorApellido(filas);
}

function renderUbicacion() {
  renderComparacion();
  const filas = filasUbicacion();
  // Opciones del selector de mesa, con las sillas que le quedan a cada una
  const todos = lugares();
  const opcionesMesa = state.mesas.map((m) => {
    const { libres } = ocupacionDe(m, todos);
    const cupo = libres > 0 ? `${libres} ${libres === 1 ? 'libre' : 'libres'}` : libres === 0 ? 'llena' : `${-libres} de más`;
    return { id: m.id, texto: `${m.nombre} · ${cupo}` };
  });
  const cuenta = (a) => filas.filter((f) => f.aviso === a).length;
  $('ubi-stats').innerHTML = [
    stat('Con mesa', filas.length - cuenta('sin_mesa'), `de ${filas.length} invitaciones`),
    stat('Avisados', cuenta('avisado'), cuenta('cambio') ? `${cuenta('cambio')} cambiaron de mesa después` : '', 'ok'),
    stat('Por avisar', cuenta('por_avisar') + cuenta('cambio'), 'con mesa y teléfono', 'pending'),
    stat('Sin teléfono', cuenta('sin_telefono'), cuenta('sin_mesa') ? `${cuenta('sin_mesa')} sin mesa todavía` : '', 'no')
  ].join('');

  const q = sinAcentos($('ubi-buscar').value.trim());
  const filtro = $('ubi-filtro').value;
  const lista = filas.filter((f) => {
    if (q && !sinAcentos(`${f.nombre} ${f.apellido} ${f.inv.telefono || ''} ${f.ubi.texto}`).includes(q)) return false;
    return filtro === 'todos' || f.aviso === filtro;
  });

  const tbody = $('ubi-tbody');
  tbody.innerHTML = '';
  if (!lista.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${filas.length ? 'Ningún invitado coincide.' : 'Aún no hay invitados.'}</td></tr>`;
    return;
  }

  for (const { inv, ubi, apellido, aviso } of lista) {
    const [texto, clase] = ETIQUETA_AVISO[aviso];
    const hecho = aviso === 'avisado';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="c-guest">
        <div class="guest">
          <span class="avatar avatar--${tonoAvatar(inv.nombre)}">${esc(iniciales(apellido))}</span>
          <div>
            <strong>${esc(inv.nombre)}</strong>
            <span class="sub">Apellido: ${esc(apellido)}</span>
          </div>
        </div>
      </td>
      <td class="c-tel ${inv.telefono ? '' : 'is-vacio'}"><span class="solo-cel">${ICONO.telefono}</span>${esc(inv.telefono || '') || '<span class="sub">—</span>'}</td>
      <td class="c-pases nowrap"><span class="solo-cel">${ICONO.personas}</span><span>${ubi.personas} ${ubi.personas === 1 ? 'persona' : 'personas'}</span></td>
      <td class="c-estado"><span class="badge ${clase}">${texto}</span></td>
      <td class="c-mesa c-mesa--elegir">
        <select class="mesa-select ${ubi.principal ? '' : 'mesa-select--vacia'}" data-act="mesa" aria-label="Mesa de ${esc(inv.nombre)}">
          <option value="">Sin mesa — elegir…</option>
          ${opcionesMesa.map((o) => `<option value="${o.id}" ${ubi.principal && ubi.principal.id === o.id ? 'selected' : ''}>${esc(o.texto)}</option>`).join('')}
          <option value="__nueva">+ Mesa nueva…</option>
        </select>
        ${ubi.grupos.length ? `<span class="sub">${ubi.resto} ${ubi.resto === 1 ? 'persona' : 'personas'} en esta mesa</span>` : ''}
        ${ubi.ninosAparte ? `<span class="sub">Niños: ${esc(ubi.ninosAparte)}</span>` : ''}
        ${ubi.grupos.map((g) => `<div class="grupo-linea">
          <span class="grupo-linea__quien">${esc(g.nombre || 'Grupo')} · ${g.n}</span>
          <select class="mesa-select ${g.mesa ? '' : 'mesa-select--vacia'}" data-grupo="${g.id}" aria-label="Mesa de ${esc(g.nombre || 'Grupo')} de ${esc(inv.nombre)}">
            <option value="">Sin mesa — elegir…</option>
            ${opcionesMesa.map((o) => `<option value="${o.id}" ${g.mesa && g.mesa.id === o.id ? 'selected' : ''}>${esc(o.texto)}</option>`).join('')}
          </select>
          <button type="button" class="btn-x" data-juntar="${g.id}" title="Volver a juntarlos con su invitación">×</button>
        </div>`).join('')}
        ${ubi.resto > 1 ? '<button type="button" class="btn-link btn-separar" data-act="separar">Separar personas en otra mesa…</button>' : ''}
      </td>
      <td class="c-enlace nowrap">
        <a class="btn-mini btn-mini--wa ${ubi.texto ? '' : 'is-off'}" ${ubi.texto ? `href="${urlWaMesa(inv, ubi)}" target="_blank" rel="noopener"` : 'aria-disabled="true"'}
          title="${ubi.texto ? 'Enviar su mesa por WhatsApp' : 'Primero asígnale una mesa en la pestaña Mesas'}">${ICONO.whatsapp}<span>${hecho ? 'Reenviar' : 'Enviar mesa'}</span></a>
      </td>
      <td class="c-acc nowrap">
        <button class="btn-icon ${hecho ? 'btn-icon--hecho' : ''}" data-act="marcar" ${ubi.texto ? '' : 'disabled'}
          title="${hecho ? 'Quitar la marca de avisado' : 'Marcar como avisado'}" aria-label="${hecho ? 'Quitar la marca de avisado' : 'Marcar como avisado'} a ${esc(inv.nombre)}" aria-pressed="${hecho}">${ICONO_HECHO}</button>
      </td>
    `;
    // Al abrir WhatsApp queda anotado qué mesa se le avisó
    const enviar = tr.querySelector('a.btn-mini--wa[href]');
    if (enviar) enviar.addEventListener('click', () => marcarAviso(inv, ubi.firma));
    tr.querySelector('[data-act="marcar"]').addEventListener('click', () => marcarAviso(inv, hecho ? null : ubi.firma));
    tr.querySelector('[data-act="mesa"]').addEventListener('change', (e) => {
      if (e.target.value === '__nueva') mesaNuevaPara(inv);
      else asignarDesdeLista(inv, e.target.value || null);
    });
    tr.querySelectorAll('[data-grupo]').forEach((s) =>
      s.addEventListener('change', () => asignarMesa(inv.id, s.value || null, `g:${s.dataset.grupo}`)));
    tr.querySelectorAll('[data-juntar]').forEach((b) =>
      b.addEventListener('click', () => juntarGrupo(inv, b.dataset.juntar)));
    const separar = tr.querySelector('[data-act="separar"]');
    if (separar) separar.addEventListener('click', () => abrirSeparar(inv));
    tbody.appendChild(tr);
  }
}

// ---- Lista en PDF, de la A a la Z por apellido ----
let jsPdfCargando = null;
function cargarJsPdf() {
  if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF);
  jsPdfCargando = jsPdfCargando || new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/jspdf.umd.min.js';
    s.onload = () => resolve(window.jspdf.jsPDF);
    s.onerror = () => { jsPdfCargando = null; reject(new Error('No se pudo cargar el generador de PDF.')); };
    document.head.appendChild(s);
  });
  return jsPdfCargando;
}

// Una fila por persona cuando la invitación tiene sus nombres (campo personas);
// si no los tiene, una fila por la invitación entera. Ordenadas por apellido.
function filasPersonas(soloNinos) {
  const filas = [];
  for (const inv of state.invitados) {
    if (estadoDe(inv) === 'no_asiste') continue;
    const ubi = ubicacionDe(inv);
    const { adultos, ninos } = ocupaDe(inv);
    const mesaAdultos = ubi.texto.split(' · ').filter((s) => !s.startsWith('niños: ')).join(' · ');
    const mesaNinos = ubi.ninosAparte || (ubi.principal ? ubi.principal.nombre : '');
    const lista = Array.isArray(inv.personas) ? inv.personas.filter((p) => p && p.nombre) : [];
    // Cada persona sabe en qué parte de la invitación va (p.g = id del grupo; vacío = la principal)
    const mesaDePersona = (p) => {
      if (!('g' in p)) return mesaAdultos;
      const g = p.g ? ubi.grupos.find((x) => x.id === p.g) : null;
      if (p.g && g) return g.mesa ? g.mesa.nombre : '';
      return ubi.principal && adultos ? ubi.principal.nombre : '';
    };
    if (lista.length) {
      for (const p of lista) {
        if (soloNinos && !p.nino) continue;
        filas.push({
          apellido: (p.apellido || '').trim() || apellidoDe(p.nombre),
          nombre: soloNinos ? `${p.nombre} · con ${inv.nombre}` : p.nombre,
          personas: '',
          nino: !!p.nino,
          mesa: p.nino ? mesaNinos : mesaDePersona(p)
        });
      }
    } else if (!soloNinos) {
      const n = adultos + ninos;
      filas.push({ apellido: apellidoInv(inv), nombre: n > 1 ? `${inv.nombre} (${n} personas)` : inv.nombre, personas: '', mesa: ubi.texto });
    } else if (ninos) {
      filas.push({ apellido: apellidoInv(inv), nombre: `${ninos} ${ninos === 1 ? 'niño' : 'niños'} de ${inv.nombre}`, personas: '', mesa: mesaNinos });
    }
  }
  return ordenarPorApellido(filas);
}

async function descargarLista(soloNinos) {
  const estado = $('ubi-pdf-status');
  let filas = filasPersonas(soloNinos);
  // En la lista general van primero los mayores (A-Z) y al final los niños (A-Z)
  const ninosAlFinal = soloNinos ? [] : filas.filter((f) => f.nino);
  if (ninosAlFinal.length) filas = filas.filter((f) => !f.nino);
  if (!filas.length && !ninosAlFinal.length) {
    estado.textContent = soloNinos ? 'No hay niños en la lista.' : 'Aún no hay invitados para la lista.';
    estado.className = 'form-status form-status--error';
    return;
  }
  estado.textContent = 'Preparando el PDF...';
  estado.className = 'form-status';
  try {
    const JsPDF = await cargarJsPdf();
    const mayores = filas.length;
    const sinMesa = filas.concat(ninosAlFinal).filter((f) => !f.mesa).length;
    if (ninosAlFinal.length) filas = [...filas, { seccion: `Niños (${ninosAlFinal.length})` }, ...ninosAlFinal];
    const hoy = new Date().toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric' });
    const que = soloNinos ? 'niños' : 'personas';
    const pdf = crearPdf(JsPDF, {
      titulo: 'Alondra & Julio',
      subtitulo: soloNinos ? 'Lista de niños por apellido (A-Z) y su mesa' : 'Lista de invitados por apellido (A-Z) y su mesa',
      resumen: (ninosAlFinal.length ? `${mayores + ninosAlFinal.length} personas: ${mayores} mayores y ${ninosAlFinal.length} niños` : `${filas.length} ${que}`) + (sinMesa ? ` · ${sinMesa} sin mesa` : '') + ` · actualizada el ${hoy}`,
      tercera: '',
      filas: filas.map((f) => (f.seccion ? f : { ...f, mesa: f.mesa || 'Sin mesa' }))
    });
    pdf.save(soloNinos ? 'lista-ninos-mesas.pdf' : 'lista-invitados-mesas.pdf');
    estado.textContent = `Listo: ${ninosAlFinal.length ? `${mayores} mayores y ${ninosAlFinal.length} niños` : `${filas.length} ${que}`} en ${pdf.getNumberOfPages()} hojas.`
      + (sinMesa ? ` Ojo: ${sinMesa} todavía no tienen mesa.` : '');
    estado.className = 'form-status form-status--ok';
  } catch (err) {
    console.error(err);
    estado.textContent = `No se pudo crear el PDF: ${err.message}`;
    estado.className = 'form-status form-status--error';
  }
}
$('ubi-pdf').addEventListener('click', () => descargarLista(false));
$('ubi-pdf-ninos').addEventListener('click', () => descargarLista(true));

// ---- Lista final (CSV): se compara con los invitados del panel ----
// El archivo es la lista definitiva: muestra quiénes sobran en el panel (para
// borrarlos), quiénes faltan y qué teléfonos cambiaron. Nada se guarda ni se
// borra hasta tocar el botón de cada cosa. La lista leída vive solo en esta
// página: al recargar hay que subirla de nuevo.
let listaFinal = null; // { archivo, filas: [{ nombre, telefono, maxAdultos, maxNinos, notas }], conPases }

// Nombre sin signos ni acompañantes: "Miguel Angel Bernal y Flia." = "miguel angel bernal"
const claveFloja = (n) => claveNombre(n)
  .replace(/[^a-z ]/g, ' ')
  .replace(/\s+(y|e)\s+(flia|familia|sra|sr|senor\w*|espos\w*|hrn|herm\w*|hij\w*|acomp\w*|novi\w*|pareja)\b.*$/, '')
  .replace(/\s+/g, ' ').trim();

// Un invitado del panel "está en la lista" si coincide el nombre (tal cual o
// sin "y Flia"/signos) o el teléfono. Ante la duda se queda: solo sobra el
// que no coincide por ningún lado.
function compararLista() {
  if (!listaFinal) return null;
  const porNombre = new Map();
  const porFloja = new Map();
  const porTel = new Map();
  const anotar = (mapa, clave, f) => { if (clave && !mapa.has(clave)) mapa.set(clave, f); };
  for (const f of listaFinal.filas) {
    anotar(porNombre, claveNombre(f.nombre), f);
    anotar(porFloja, claveFloja(f.nombre), f);
    anotar(porTel, telefonoWa(f.telefono), f);
  }
  const usadas = new Set();
  const coinciden = [];
  const sobran = [];
  for (const inv of state.invitados) {
    const f = porNombre.get(claveNombre(inv.nombre)) || porFloja.get(claveFloja(inv.nombre)) || porTel.get(telefonoWa(inv.telefono));
    if (f) { usadas.add(f); coinciden.push({ inv, f }); } else sobran.push(inv);
  }
  const faltan = listaFinal.filas.filter((f) => !usadas.has(f));
  // Un teléfono por invitado: el de la primera fila del archivo que coincide con él
  const telefonos = coinciden.filter(({ inv, f }) => telefonoWa(f.telefono) && telefonoWa(f.telefono) !== telefonoWa(inv.telefono));
  return { coinciden, sobran, faltan, telefonos };
}

$('ubi-csv-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const estado = $('ubi-csv-status');
  estado.textContent = 'Leyendo archivo...';
  estado.className = 'form-status';

  try {
    const crudas = parseCsv(await leerTexto(file));
    if (!crudas.length) throw new Error('El archivo está vacío.');

    const col = {};
    for (const h of Object.keys(crudas[0])) {
      const k = sinAcentos(h).replace(/[^a-z]/g, '');
      for (const [campo, nombres] of Object.entries(COLUMNAS_INV)) {
        if (!col[campo] && nombres.includes(k)) col[campo] = h;
      }
    }
    if (!col.nombre) throw new Error('El archivo necesita la columna "Invitado" (o "Nombre").');

    const vistos = new Set();
    const filas = [];
    for (const fila of crudas) {
      const nombre = String(fila[col.nombre] || '').replace(/\s+/g, ' ').trim();
      if (!nombre || claveNombre(nombre) === 'total' || vistos.has(claveNombre(nombre))) continue;
      vistos.add(claveNombre(nombre));
      filas.push({
        nombre,
        telefono: col.telefono ? String(fila[col.telefono] || '').trim() : '',
        maxAdultos: col.maxAdultos ? pasesCsv(fila[col.maxAdultos]) : 0,
        maxNinos: col.maxNinos ? pasesCsv(fila[col.maxNinos]) : 0,
        notas: col.notas ? String(fila[col.notas] || '').trim() : ''
      });
    }
    if (!filas.length) throw new Error('El archivo no tiene invitados.');

    listaFinal = { archivo: file.name, filas, conPases: !!col.maxAdultos };
    estado.textContent = `Lista leída: ${filas.length} invitados. Revisa la comparación de abajo; todavía no se cambió nada.`;
    estado.className = 'form-status form-status--ok';
    renderUbicacion();
    $('ubi-comparacion').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    console.error(err);
    estado.textContent = `No se pudo leer: ${err.message}`;
    estado.className = 'form-status form-status--error';
  } finally {
    e.target.value = '';
  }
});

function renderComparacion() {
  const caja = $('ubi-comparacion');
  const c = compararLista();
  caja.hidden = !c;
  if (!c) return;

  const nombres = (items) => `<ul class="cmp-nombres">${items.join('')}</ul>`;
  const sinMesa = c.coinciden.filter(({ inv }) => estadoDe(inv) !== 'no_asiste' && !ubicacionDe(inv).texto).length;
  const pocoParecido = c.coinciden.length < state.invitados.length / 2;

  let html = `
    <div class="mesa-detalle__head">
      <h3>Comparación con la lista final</h3>
      <button type="button" class="btn-x" data-cmp="cerrar" title="Cerrar la comparación">×</button>
    </div>
    <p class="sub">${esc(listaFinal.archivo)} · ${listaFinal.filas.length} invitados en el archivo · ${state.invitados.length} en el panel</p>
    ${pocoParecido ? '<p class="form-status form-status--error">Ojo: menos de la mitad de los invitados del panel aparece en este archivo. Revisa que sea el archivo correcto antes de borrar.</p>' : ''}
    <div class="cmp-bloque cmp-bloque--ok">
      <strong>${c.coinciden.length} están en la lista final y se quedan.</strong>
      <span class="sub">${sinMesa ? `${sinMesa} todavía no tienen mesa: elígela en la columna "Mesa" de la lista de abajo.` : 'Todos tienen mesa.'}</span>
      ${sinMesa ? '<div class="btn-row"><button type="button" class="btn btn--small btn--ghost" data-cmp="ver-sin-mesa">Ver los que no tienen mesa</button></div>' : ''}
    </div>`;

  if (c.telefonos.length) {
    html += `<div class="cmp-bloque">
      <strong>${c.telefonos.length} tienen otro teléfono en el archivo.</strong>
      ${nombres(c.telefonos.map(({ inv, f }) => `<li>${esc(inv.nombre)} <span class="sub">${esc(inv.telefono || 'sin teléfono')} → ${esc(f.telefono)}</span></li>`))}
      <div class="btn-row"><button type="button" class="btn btn--small" data-cmp="telefonos">Guardar ${c.telefonos.length} teléfonos</button></div>
    </div>`;
  }

  if (c.sobran.length) {
    html += `<div class="cmp-bloque cmp-bloque--no">
      <strong>${c.sobran.length} del panel NO están en la lista final.</strong>
      <span class="sub">Si los borras, su enlace de invitación deja de funcionar. Antes de borrar se descarga una copia de respaldo.</span>
      ${nombres(c.sobran.map((inv) => {
        const mesa = ubicacionDe(inv).texto;
        return `<li>${esc(inv.nombre)} <span class="sub">${ETIQUETA[estadoDe(inv)][0]}${mesa ? ` · ${esc(mesa)}` : ''}</span></li>`;
      }))}
      <div class="btn-row"><button type="button" class="btn btn--small btn--ghost btn--danger" data-cmp="borrar">Borrar los ${c.sobran.length} que no están en la lista</button></div>
    </div>`;
  } else {
    html += '<div class="cmp-bloque cmp-bloque--ok"><strong>Nadie sobra:</strong> <span class="sub">todos los invitados del panel están en el archivo.</span></div>';
  }

  if (c.faltan.length) {
    const sinPases = c.faltan.filter((f) => f.maxAdultos + f.maxNinos === 0).length;
    const agregables = c.faltan.length - sinPases;
    html += `<div class="cmp-bloque cmp-bloque--pend">
      <strong>${c.faltan.length} del archivo no están en el panel.</strong>
      <span class="sub">${!listaFinal.conPases
        ? 'Para agregarlos desde aquí el archivo necesita la columna "Adultos" (y "Niños" si hay). También puedes agregarlos en la pestaña Invitados.'
        : sinPases ? `${sinPases} no tienen pases en el archivo y no se pueden agregar.` : 'Se agregan con sus pases y su enlace propio.'}</span>
      ${nombres(c.faltan.map((f) => `<li>${esc(f.nombre)}${f.telefono ? ` <span class="sub">${esc(f.telefono)}</span>` : ''}</li>`))}
      ${listaFinal.conPases && agregables ? `<div class="btn-row"><button type="button" class="btn btn--small" data-cmp="agregar">Agregar ${agregables} invitados</button></div>` : ''}
    </div>`;
  }
  caja.innerHTML = html;
}

$('ubi-comparacion').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-cmp]');
  if (!btn) return;
  const c = compararLista();
  if (!c) return;
  const accion = btn.dataset.cmp;

  if (accion === 'cerrar') {
    listaFinal = null;
    $('ubi-csv-status').textContent = '';
    renderUbicacion();
    return;
  }
  if (accion === 'ver-sin-mesa') {
    $('ubi-buscar').value = '';
    $('ubi-filtro').value = 'sin_mesa';
    renderUbicacion();
    $('ubi-tbody').closest('.table-wrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  btn.disabled = true;
  try {
    if (accion === 'telefonos') {
      for (let i = 0; i < c.telefonos.length; i += 400) {
        const batch = writeBatch(db);
        for (const { inv, f } of c.telefonos.slice(i, i + 400)) batch.update(doc(db, 'invitados', inv.id), { telefono: f.telefono });
        await batch.commit();
      }
      toast(`${c.telefonos.length} teléfonos guardados`);
    } else if (accion === 'borrar') {
      const muestra = c.sobran.slice(0, 15).map((i) => `• ${i.nombre}`).join('\n');
      const resto = c.sobran.length > 15 ? `\n… y ${c.sobran.length - 15} más` : '';
      if (!confirm(`Se van a BORRAR ${c.sobran.length} invitados que no están en la lista final:\n\n${muestra}${resto}\n\nSus enlaces dejarán de funcionar y no se puede deshacer. ¿Borrar?`)) return;
      descargarRespaldo(c.sobran);
      for (let i = 0; i < c.sobran.length; i += 200) {
        const batch = writeBatch(db);
        for (const inv of c.sobran.slice(i, i + 200)) {
          batch.delete(doc(db, 'invitados', inv.id));
          if (inv.codigo) batch.delete(doc(db, 'enlaces', inv.codigo));
        }
        await batch.commit();
      }
      toast(`${c.sobran.length} invitados borrados`);
    } else if (accion === 'agregar') {
      const nuevos = c.faltan.filter((f) => f.maxAdultos + f.maxNinos > 0);
      if (!confirm(`Se agregarán ${nuevos.length} invitados con su enlace propio. ¿Continuar?`)) return;
      const codigos = new Set(state.invitados.map((i) => i.codigo));
      for (let i = 0; i < nuevos.length; i += 200) {
        const batch = writeBatch(db);
        for (const datos of nuevos.slice(i, i + 200)) {
          let codigo = nuevoCodigo();
          while (codigos.has(codigo)) codigo = nuevoCodigo();
          codigos.add(codigo);
          const ref = doc(collection(db, 'invitados'));
          batch.set(ref, { ...datos, codigo, mesaId: null, mesaNinosId: null, creadoEn: serverTimestamp() });
          batch.set(doc(db, 'enlaces', codigo), enlacePublico(ref.id, datos));
        }
        await batch.commit();
      }
      toast(`${nuevos.length} invitados agregados`);
    }
  } catch (err) {
    console.error(err);
    toast('No se pudo completar. Revisa la conexión y vuelve a intentar.');
  } finally {
    btn.disabled = false;
    renderUbicacion();
  }
});

// Copia de los invitados que se van a borrar, en el mismo formato que se importa
// en la pestaña Invitados (por si alguno se borró por error)
function descargarRespaldo(invitados) {
  const celda = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lineas = [['Invitado', 'Adultos', 'Niños', 'Teléfono', 'Notas'].join(',')]
    .concat(invitados.map((i) => [celda(i.nombre), Number(i.maxAdultos) || 0, Number(i.maxNinos) || 0, celda(i.telefono), celda(i.notas)].join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'invitados-borrados-respaldo.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---- Elegir la mesa desde la lista ----
// Mueve a los adultos; los niños los acompañan salvo que ya estén en otra mesa
// (por ejemplo, una mesa de niños).
async function asignarDesdeLista(inv, mesaId) {
  const { adultos, ninos } = ocupaDe(inv);
  const existe = (id) => state.mesas.some((m) => m.id === id);
  const cambios = {};
  if (adultos || !ninos) {
    cambios.mesaId = mesaId;
    if (ninos && (!existe(inv.mesaNinosId) || inv.mesaNinosId === inv.mesaId)) cambios.mesaNinosId = mesaId;
  } else {
    cambios.mesaNinosId = mesaId;
  }
  try {
    await updateDoc(doc(db, 'invitados', inv.id), cambios);
    const mesa = state.mesas.find((m) => m.id === mesaId);
    toast(mesa ? `${inv.nombre} → ${mesa.nombre}` : `${inv.nombre}: sin mesa`);
  } catch (err) {
    console.error(err);
    toast('No se pudo asignar la mesa');
    renderUbicacion();
  }
}

// ---- Separar personas de una invitación en otra mesa ----
let separando = null; // invitado abierto en el cuadro "Separar"

function abrirSeparar(inv) {
  if (!inv) return;
  const { resto } = partesDe(inv);
  if (resto < 2) { toast('Esta invitación ya no tiene más personas para separar'); return; }
  separando = inv;
  $('sep-texto').textContent = `${inv.nombre}: ${resto} personas en su mesa. Elige cuántas se sientan aparte (al menos una se queda).`;
  $('sep-n').max = resto - 1;
  $('sep-n').value = Math.min(2, resto - 1);
  $('sep-nombre').value = '';
  const todos = lugares();
  $('sep-mesa').innerHTML = '<option value="">Elegir después</option>' + state.mesas.map((m) => {
    const { libres } = ocupacionDe(m, todos);
    return `<option value="${m.id}">${esc(m.nombre)} · ${libres > 0 ? `${libres} libres` : 'llena'}</option>`;
  }).join('');
  $('sep-status').textContent = '';
  $('sep-dialog').showModal();
}

$('sep-cancelar').addEventListener('click', () => $('sep-dialog').close());
$('sep-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const inv = separando && state.invitados.find((i) => i.id === separando.id);
  if (!inv) { $('sep-dialog').close(); return; }
  const { resto } = partesDe(inv);
  const n = Math.floor(Number($('sep-n').value) || 0);
  if (n < 1 || n > resto - 1) {
    $('sep-status').textContent = `Tiene que ser entre 1 y ${resto - 1}.`;
    $('sep-status').className = 'form-status form-status--error';
    return;
  }
  const grupo = { id: nuevoCodigo().slice(0, 6), n, nombre: $('sep-nombre').value.trim() || 'Hijos', mesaId: $('sep-mesa').value || null };
  try {
    await updateDoc(doc(db, 'invitados', inv.id), { grupos: [...(Array.isArray(inv.grupos) ? inv.grupos : []), grupo] });
    $('sep-dialog').close();
    toast(`${grupo.nombre} de ${inv.nombre}: ${n} ${n === 1 ? 'persona' : 'personas'} aparte`);
  } catch (err) {
    console.error(err);
    $('sep-status').textContent = 'No se pudo guardar.';
    $('sep-status').className = 'form-status form-status--error';
  }
});

async function juntarGrupo(inv, grupoId) {
  try {
    await updateDoc(doc(db, 'invitados', inv.id), { grupos: (inv.grupos || []).filter((g) => g.id !== grupoId) });
    toast(`${inv.nombre}: otra vez todos juntos`);
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar');
  }
}

async function mesaNuevaPara(inv) {
  const nombre = (prompt('Nombre de la mesa nueva:', `Mesa ${state.mesas.length + 1}`) || '').trim();
  if (!nombre) { renderUbicacion(); return; }
  try {
    const orden = state.mesas.length ? Math.max(...state.mesas.map((m) => m.orden || 0)) + 1 : 1;
    const pos = posicionLibre();
    const ref = await addDoc(collection(db, 'mesas'), {
      nombre, capacidad: 10, forma: 'redonda', paraNinos: false, orden, x: pos.x, y: pos.y, creadoEn: serverTimestamp()
    });
    await asignarDesdeLista(inv, ref.id);
  } catch (err) {
    console.error(err);
    toast('No se pudo crear la mesa');
    renderUbicacion();
  }
}

// =====================================================================
// UTILIDADES
// =====================================================================
async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    toast('Enlace copiado');
  } catch {
    prompt('Copia el enlace:', texto);
  }
}

let toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2200);
}

function esc(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML.replace(/"/g, '&quot;'); // también sirve dentro de atributos
}
