// Avisos al teléfono (Web Push) sin librerías: el cifrado del contenido (RFC 8291, aes128gcm de RFC 8188) y la firma
// que identifica al servidor ante el servicio de avisos del teléfono (VAPID, RFC 8292). Solo usa WebCrypto, así que
// corre igual en la función del servidor (Deno) y en las pruebas (Node).

const sutil = globalThis.crypto.subtle;
const texto = new TextEncoder();

/* Base64 para direcciones (sin relleno), como lo usan las suscripciones y VAPID. */
export function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function deb64u(t) {
  const limpio = String(t).replace(/-/g, "+").replace(/_/g, "/");
  const s = atob(limpio + "=".repeat((4 - (limpio.length % 4)) % 4));
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
function unir(...partes) {
  const n = partes.reduce((t, p) => t + p.length, 0), o = new Uint8Array(n);
  let i = 0;
  for (const p of partes) { o.set(p, i); i += p.length; }
  return o;
}
async function hmac(clave, datos) {
  const k = await sutil.importKey("raw", clave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await sutil.sign("HMAC", k, datos));
}

/* Servicios de avisos de los navegadores: solo a esas direcciones se mandan avisos. */
export function servicioConocido(endpoint) {
  let u;
  try { u = new URL(endpoint); } catch (_e) { return false; }
  if (u.protocol !== "https:") return false;
  const h = u.hostname;
  return h === "fcm.googleapis.com" || h === "updates.push.services.mozilla.com" || h === "push.services.mozilla.com" ||
    /(^|\.)push\.apple\.com$/.test(h) || /(^|\.)notify\.windows\.com$/.test(h);
}

/* Cifra el contenido para una suscripción (p256dh y auth en base64). `sal` y `efimera` ({d, x, y}) solo para las pruebas. */
export async function cifrar(o) {
  const ua = deb64u(o.p256dh), auth = deb64u(o.auth);
  if (ua.length !== 65 || ua[0] !== 4 || auth.length !== 16) throw new Error("suscripción inválida");
  const sal = o.sal ? deb64u(o.sal) : globalThis.crypto.getRandomValues(new Uint8Array(16));
  let privada, asPub;
  if (o.efimera) {
    privada = await sutil.importKey("jwk", { kty: "EC", crv: "P-256", d: o.efimera.d, x: o.efimera.x, y: o.efimera.y, ext: true }, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    asPub = unir([4], deb64u(o.efimera.x), deb64u(o.efimera.y));
  } else {
    const par = await sutil.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    privada = par.privateKey;
    asPub = new Uint8Array(await sutil.exportKey("raw", par.publicKey));
  }
  const uaClave = await sutil.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const compartido = new Uint8Array(await sutil.deriveBits({ name: "ECDH", public: uaClave }, privada, 256));
  const prkClave = await hmac(auth, compartido);
  const ikm = (await hmac(prkClave, unir(texto.encode("WebPush: info"), [0], ua, asPub, [1]))).slice(0, 32);
  const prk = await hmac(sal, ikm);
  const cek = (await hmac(prk, unir(texto.encode("Content-Encoding: aes128gcm"), [0], [1]))).slice(0, 16);
  const nonce = (await hmac(prk, unir(texto.encode("Content-Encoding: nonce"), [0], [1]))).slice(0, 12);
  const k = await sutil.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await sutil.encrypt({ name: "AES-GCM", iv: nonce }, k, unir(o.cuerpo, [2])));
  const rs = 4096;
  return unir(sal, [(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255], [65], asPub, cifrado);
}

/* La firma VAPID: un JWT ES256 para el servicio de avisos (aud), con un contacto (sub) y un vencimiento (exp). */
export async function firmaVapid(aud, sub, privada, exp) {
  const cabeza = b64u(texto.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const datos = b64u(texto.encode(JSON.stringify({ aud: aud, exp: exp, sub: sub })));
  const k = await sutil.importKey("jwk", { kty: "EC", crv: "P-256", d: privada.d, x: privada.x, y: privada.y, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const firma = new Uint8Array(await sutil.sign({ name: "ECDSA", hash: "SHA-256" }, k, texto.encode(cabeza + "." + datos)));
  return cabeza + "." + datos + "." + b64u(firma);
}

/* Un par de claves nuevo para VAPID: la pública va a los teléfonos; la privada queda guardada en el servidor. */
export async function generarVapid() {
  const par = await sutil.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await sutil.exportKey("jwk", par.privateKey);
  const publica = new Uint8Array(await sutil.exportKey("raw", par.publicKey));
  return { publica: b64u(publica), privada: { d: jwk.d, x: jwk.x, y: jwk.y } };
}

/* Manda un aviso a una suscripción. Devuelve el código del servicio (201 es que lo tomó; 404 y 410, que ya no existe). */
export async function enviar(s, datos, vapid, opciones) {
  if (!servicioConocido(s.endpoint)) return 400;
  const o = opciones || {}, url = new URL(s.endpoint);
  const jwt = await firmaVapid(url.origin, vapid.sub, vapid.privada, Math.floor(Date.now() / 1000) + 12 * 3600);
  const cuerpo = await cifrar({ p256dh: s.p256dh, auth: s.auth, cuerpo: texto.encode(JSON.stringify(datos)) });
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), 10000);
  try {
    const r = await fetch(s.endpoint, {
      method: "POST", signal: corte.signal, body: cuerpo,
      headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(o.ttl || 3600), Urgency: o.urgencia || "normal", Authorization: "vapid t=" + jwt + ", k=" + vapid.publica },
    });
    try { if (r.body) await r.body.cancel(); } catch (_e) { /* nada que cerrar */ }
    return r.status;
  } catch (_e) {
    return 0;
  } finally {
    clearTimeout(reloj);
  }
}
