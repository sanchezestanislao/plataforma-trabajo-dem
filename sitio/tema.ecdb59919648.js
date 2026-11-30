/* Apariencia elegida en este equipo. Corre antes de dibujar la página, para que no parpadee.
   Sin nada guardado la aplicación se ve en claro; lo demás se elige en Configuración. */
(function () {
  try {
    var t = localStorage.getItem('plataforma-tema');
    if (t === 'oscuro' || t === 'telefono') document.documentElement.setAttribute('data-tema', t);
  } catch (e) { /* sin almacenamiento, queda en claro */ }
})();
