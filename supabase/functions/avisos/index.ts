// @ts-nocheck
// Manda los avisos al teléfono que preparó la base (dem.notificaciones). La llama la base (dem.disparar_avisos) cada vez
// que hay avisos esperando, con la llave que guarda en Vault (avisos_token): sin esa llave no hace nada. Se conecta a la
// base con la dirección que el servidor le da a cada función (SUPABASE_DB_URL), así que no necesita ninguna clave aparte.
// La primera vez genera las claves VAPID y las deja en Vault; la pública queda también en dem.config.vapid, que es la que
// usan los teléfonos para activar los avisos. El cifrado y la firma están en webpush.js.
import postgres from "https://deno.land/x/postgresjs@v3.4.5/mod.js";
import { enviar, generarVapid } from "./webpush.js";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL"), { max: 2, prepare: false, idle_timeout: 20, connect_timeout: 10 });
const CONTACTO = "https://desarrollo.site";
let llave = null, claves = null;

const responder = (cuerpo, estado) => new Response(JSON.stringify(cuerpo), { status: estado || 200, headers: { "Content-Type": "application/json" } });
function iguales(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function secreto(nombre) {
  const r = await sql`select decrypted_secret from vault.decrypted_secrets where name = ${nombre}`;
  return r.length ? r[0].decrypted_secret : null;
}
async function vapid() {
  if (claves) return claves;
  let t = await secreto("avisos_vapid");
  if (!t) {
    t = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(74120012)`;
      const r = await tx`select decrypted_secret from vault.decrypted_secrets where name = 'avisos_vapid'`;
      if (r.length) return r[0].decrypted_secret;
      const nuevo = JSON.stringify(await generarVapid());
      await tx`select vault.create_secret(${nuevo}, 'avisos_vapid', 'Claves de los avisos al teléfono (VAPID)')`;
      return nuevo;
    });
  }
  const k = JSON.parse(t);
  await sql`update dem.config set vapid = ${k.publica} where id and vapid is distinct from ${k.publica}`;
  claves = { publica: k.publica, privada: k.privada, sub: CONTACTO };
  return claves;
}

async function atender(req) {
  if (req.method !== "POST") return responder({ ok: false }, 405);
  if (!llave) llave = await secreto("avisos_token");
  if (!iguales(req.headers.get("x-avisos") || "", llave)) return responder({ ok: false }, 401);
  const k = await vapid();
  const lote = (await sql`select dem.notif_tomar(100) as l`)[0].l || [];
  const resultados = [];
  for (const n of lote) {
    const ttl = Math.max(60, Math.min(86400, Math.round((Date.parse(n.vence) - Date.now()) / 1000)));
    const datos = { t: n.titulo, b: n.cuerpo, u: n.url, g: n.clave };
    const subs = await Promise.all(n.subs.map(async (s) => ({ id: s.id, codigo: await enviar(s, datos, k, { ttl: ttl, urgencia: n.urgente ? "high" : "normal" }) })));
    resultados.push({ id: n.id, subs: subs });
  }
  if (resultados.length) await sql`select dem.notif_resultado(${sql.json(resultados)})`;
  return responder({ ok: true, avisos: resultados.length, publica: k.publica });
}

Deno.serve(async (req) => {
  try { return await atender(req); }
  catch (e) { console.error("avisos:", e && e.message); return responder({ ok: false, error: "interno" }, 500); }
});
