/* Solo en el sitio publicado: instalación en el teléfono y funcionamiento sin conexión. */
(function () {
  const CLAVE_NO = 'plataforma-instalar-no';
  const caja = document.getElementById('instalar');
  const texto = document.getElementById('instalar-texto');
  const si = document.getElementById('instalar-si');
  const no = document.getElementById('instalar-no');
  let pedido = null;
  const instalada = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  const descartado = () => { try { return localStorage.getItem(CLAVE_NO) === '1'; } catch (e) { return false; } };
  function mostrar(modo) {
    if (!caja || instalada() || descartado()) return;
    if (modo === 'android') {
      texto.textContent = 'Podés instalarla en este teléfono y abrirla desde su ícono, como cualquier aplicación.';
      si.hidden = false;
      no.textContent = 'Ahora no';
    } else {
      texto.textContent = modo === 'ios'
        ? 'Para instalarla en el iPhone, tocá Compartir y elegí Agregar a inicio.'
        : 'Para instalarla en el iPhone, abrila en Safari, tocá Compartir y elegí Agregar a inicio.';
      si.hidden = true;
      no.textContent = 'Entendido';
    }
    caja.hidden = false;
  }
  function ocultar(recordar) {
    if (caja) caja.hidden = true;
    if (recordar) { try { localStorage.setItem(CLAVE_NO, '1'); } catch (e) { /* sin almacenamiento, vuelve a aparecer la próxima vez */ } }
  }
  const ua = navigator.userAgent || '';
  const esIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const modoIos = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua) ? 'ios' : 'ios-otro';
  /* Configuración muestra lo mismo que la franja de arriba, también cuando la persona ya la cerró. */
  const alCambiar = () => { if (document.getElementById('instalar-estado') && typeof render === 'function') render(); };
  function instalar() {
    if (!pedido) return false;
    pedido.prompt();
    pedido.userChoice.then(() => { pedido = null; ocultar(false); alCambiar(); }).catch(() => { /* la persona cerró el cuadro */ });
    return true;
  }
  window.instalacion = {
    /* 'instalada', 'lista' (el navegador ya ofrece instalarla), 'ios', 'ios-otro' o 'manual' */
    modo: () => (instalada() ? 'instalada' : pedido ? 'lista' : esIos ? modoIos : 'manual'),
    pedir: instalar
  };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedido = e; mostrar('android'); alCambiar(); });
  window.addEventListener('appinstalled', () => { pedido = null; ocultar(false); alCambiar(); });
  if (si) si.addEventListener('click', instalar);
  if (no) no.addEventListener('click', () => ocultar(true));
  if (esIos) mostrar(modoIos);
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* sin service worker la web funciona igual, pero necesita conexión */ });
    });
    /* Al tocar un aviso con la aplicación abierta, el service worker pide ir a su sección. */
    navigator.serviceWorker.addEventListener('message', e => {
      if (e.data && typeof e.data.ir === 'string' && /^#[a-z]+$/.test(e.data.ir)) location.hash = e.data.ir;
    });
  }
})();
