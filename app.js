import { MERCADOS, valor, media, mediana, aciertos, lineaEstimada, necesario,
         probabilidadAzar, filtrar, categorias, seguidos } from "./calculo.js?v=79cd046f38";
import { enInternet, leerDatos } from "./acceso.js?v=79cd046f38";
import { dibujarBarras } from "./grafico.js?v=79cd046f38";
import { crearEquipos, MERCADOS_EQ } from "./equipos.js?v=79cd046f38";
import { crearFutbol } from "./futbol.js?v=79cd046f38";
import { crearSimulador } from "./simulador.js?v=79cd046f38";
import { crearBajas } from "./bajas.js?v=79cd046f38";
import { crearRanking } from "./ranking.js?v=79cd046f38";
import { crearSeguir } from "./seguir.js?v=79cd046f38";
import { crearCombinadas, elegir, conjunta, pagan, lineaSegura, lineaConCuota, favoritoCasa, MERCADOS_COMBI, NOTA_COMBI } from "./combinadas.js?v=79cd046f38";

const $ = (s, raiz = document) => raiz.querySelector(s);
const vista = $("#vista");
let D = null;                    // datos preparados
let ficha = null;                // estado de la ficha abierta
let dia = null;                  // día elegido
const F = { mercado: "", lado: "", sede: "todas", partido: "", rachaMin: 7, minutos: 20,
            orden: "racha", unaPorJugador: true, sinBajas: true, sinDudas: false, soloMias: false, texto: "", tope: 40, tipo: "jugadores", mercadoEq: "" };

/* ---------- utilidades ---------- */
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n1 = (x) => x == null ? "–" : x.toLocaleString("es-ES", { maximumFractionDigits: 1 });
const n2 = (x) => x.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (x) => x == null ? "–" : `${Math.round(x * 100)} %`;
const sinTildes = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const aNumero = (t) => { const x = parseFloat(String(t).replace(",", ".")); return Number.isFinite(x) ? x : null; };
const deDia = (iso, o) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-ES", { timeZone: "UTC", ...o });
const diaCorto = (iso) => deDia(iso, { day: "numeric", month: "short" });
const hora = (utc) => new Date(utc).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const diaLocal = (utc) => new Date(utc).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" });
const palabraLado = (lado) => (lado === "mas" ? "Más" : "Menos");
const esDD = (m) => m === "dd";
const nombreLado = (m, lado) => esDD(m) ? (lado === "mas" ? "Sí" : "No") : palabraLado(lado);
const apuesta = (m, lado, linea) => esDD(m) ? `<span class="lado ${lado}">Doble-doble: ${nombreLado(m, lado).toLowerCase()}</span>`
  : `<span class="lado ${lado}">${palabraLado(lado)} de ${n1(linea)}</span> ${esc(MERCADOS[m].nombre.toLowerCase())}`;
const dosMejores = (p) => categorias(p).slice(0, 2).map(([v, c]) => `${v} ${c}`).join(" y ");
const loQueHizo = (p, m) => esDD(m) ? dosMejores(p) : valor(p, m);
const opcion = (v, texto, actual) => `<option value="${esc(v)}"${String(v) === String(actual) ? " selected" : ""}>${esc(texto)}</option>`;
const pulsado = (si) => `aria-pressed="${si ? "true" : "false"}"`;
const logo = (tri) => `<img class="logo" src="https://cdn.nba.com/logos/nba/${D.equipos[tri]?.id}/primary/L/logo.svg" alt="" loading="lazy">`;
const foto = (j) => `<span class="foto" aria-hidden="true">${esc(j.nombre.split(" ").map((p) => p[0]).slice(0, 2).join(""))}<img src="${j.id > 1e8 ? `https://a.espncdn.com/i/headshots/nba/players/full/${j.id - 1e8}` : `https://cdn.nba.com/headshots/nba/latest/260x190/${j.id}`}.png" alt="" loading="lazy"></span>`;
// Manda el parte oficial de la NBA para ese partido. Si aún no lo hay, lo de ESPN: "baja" hasta el día en que ESPN prevé su vuelta; desde entonces, "duda". "Ausente": lleva partidos sin jugar y no consta lesión.
const LESION = { baja: "Baja", dudoso: "Dudoso", cuestionable: "Cuestionable", probable: "Probable", duda: "Duda", ausente: "Ausente" };
const SUELEN = { baja: "", dudoso: "casi nunca juegan", cuestionable: "juegan 6 de cada 10", probable: "casi siempre juegan" }; // medido en 2026-27: ver parte_nba.py
const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);
const parteDe = (j, p) => j.parte?.[p?.fecha];
const estadoLesion = (j, p) => parteDe(j, p) ? parteDe(j, p)[0].replace("disponible", "") : !j.lesion ? "" : j.lesion.estado === "baja" && j.lesion.vuelta && p?.fecha >= j.lesion.vuelta ? "duda" : j.lesion.estado;
const noJuega = (j, p) => ["baja", "dudoso", "ausente"].includes(estadoLesion(j, p));
const lesion = (j, p) => estadoLesion(j, p) ? `<span class="etiqueta lesion ${noJuega(j, p) ? "es-baja" : ""}">${LESION[estadoLesion(j, p)]}</span>` : "";
// ESPN pone el 1 de octubre a quien se pierde el resto de la temporada: con fechas lejanas se enseña el año.
const diaVuelta = (iso) => (Date.parse(iso) - Date.now() > 90 * 864e5 ? deDia(iso, { day: "numeric", month: "short", year: "numeric" }) : diaCorto(iso));
const detalleLesion = (j, p) => parteDe(j, p) ? [parteDe(j, p)[1], SUELEN[parteDe(j, p)[0]]].filter(Boolean).join("; ") : ({ ausente: `sin jugar los últimos ${j.lesion?.faltas} partidos, no consta lesión`, baja: j.lesion?.vuelta && `vuelta prevista: ${diaVuelta(j.lesion.vuelta)}` })[estadoLesion(j, p)] ?? "";
const puestoDefensa = (p) => p <= 15 ? `${p}.º que menos permite` : `${31 - p}.º que más permite`;
const POSICION = { G: "Base/escolta", F: "Alero", C: "Pívot" };

// Una imagen que no carga deja ver las iniciales.
document.addEventListener("error", (e) => { if (e.target.tagName === "IMG") e.target.remove(); }, true);

/* ---------- lo que estabas mirando: sobrevive a una recarga ---------- */
let fichaPrevia = null;
function recordarVista() {
  if (!D) return;
  const f = ficha && { id: ficha.j.id, periodo: ficha.periodo, sede: ficha.sede, rival: ficha.rival, minutos: ficha.minutos, companero: ficha.companero };
  try {
    sessionStorage.setItem("vista", JSON.stringify({ cuando: Date.now(), dia, F, ficha: f, equipos: equipos.estado(), futbol: futbol.estado(), combi: combi.A, bajas: bajas.A, ranking: ranking.A, seguir: seguir.A, ruta: location.hash, y: scrollY }));
  } catch { /* modo privado */ }
}
function recuperarVista() {
  let v = null;
  try { v = JSON.parse(sessionStorage.getItem("vista")); } catch { /* nada guardado */ }
  if (!v || Date.now() - v.cuando > 6 * 3600e3) return null; // de otro momento: se empieza por el día actual
  dia = v.dia;
  Object.assign(F, v.F);
  fichaPrevia = v.ficha;
  equipos.recuperar(v.equipos);
  futbol.recuperar(v.futbol);
  Object.assign(combi.A, v.combi);
  Object.assign(bajas.A, v.bajas);
  Object.assign(ranking.A, v.ranking);
  Object.assign(seguir.A, v.seguir);
  return v.ruta === location.hash ? v.y : null;
}

/* ---------- líneas guardadas en este dispositivo ---------- */
const almacen = {
  leer() { try { return JSON.parse(localStorage.getItem("lineas")) || {}; } catch { return {}; } },
  escribir(o) { try { localStorage.setItem("lineas", JSON.stringify(o)); } catch { /* modo privado */ } },
  clave: (partido, jugador, mercado) => `${partido?.id}|${jugador.id}|${mercado}`,
  obtener(p, j, m) { return p ? this.leer()[this.clave(p, j, m)] : undefined; },
  guardar(p, j, m, dato) {
    if (!p) return;
    const o = this.leer();
    if (dato) o[this.clave(p, j, m)] = dato; else delete o[this.clave(p, j, m)];
    this.escribir(o);
  },
  limpiar() {
    const vivos = new Set(D.partidos.map((p) => p.id)), hace = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
    const o = this.leer();
    // Las de fútbol empiezan por "f" y llevan su fecha.
    for (const k of Object.keys(o)) if (k[0] === "f" ? (o[k].dia ?? "") < hace : !vivos.has(k.split("|")[0])) delete o[k];
    this.escribir(o);
  },
};

/* ---------- datos ---------- */
function preparar(crudo) {
  const aObjeto = (fila) => Object.fromEntries(crudo.columnas.map((c, i) => [c, fila[i]]));
  for (const j of crudo.jugadores) {
    j.actual = j.actual.map(aObjeto);
    j.anterior = j.anterior.map(aObjeto);
    j.minutos = media(j.actual.map((p) => p.min)) ?? 0;
    j.busqueda = sinTildes(j.nombre);
  }
  for (const temporada of Object.values(crudo.equipos_partidos)) {
    for (const [tri, lista] of Object.entries(temporada)) {
      temporada[tri] = lista.map(([fecha, rival, casa, pf, pc]) => ({ fecha, rival, casa, pf, pc, dif: pf - pc, total: pf + pc }));
    }
  }
  crudo.porId = new Map(crudo.jugadores.map((j) => [j.id, j]));
  crudo.dias = [...new Set(crudo.partidos.map((p) => p.fecha))].sort();
  return crudo;
}
// Línea y cuotas de la casa para un jugador: [línea, más, menos, otras]. null si aún no las ha publicado.
const deCasa = (p, j, m) => p?.cuotas?.jug?.[j.id]?.[m] ?? null;
const estimada = (j, m, actual) => MERCADOS[m].fija ??
  lineaEstimada((actual.length >= 10 ? actual : [...actual, ...j.anterior]).map((p) => valor(p, m))) ?? 0.5;
const pendiente = (p) => p.estado !== "final" && p.estado !== "aplazado" && Date.parse(p.utc) > Date.now() - 3 * 3600e3;
const sinEmpezar = (p) => p.estado === "previo" && Date.parse(p.utc) > Date.now(); // los datos pueden ser de hace horas
// Un partido final sin estadísticas todavía (ESPN tarda un poco) no se puede juzgar.
const conResultado = (p) => p.estado === "final" && (p.conDatos ??= D.jugadores.some((j) => partidoJugado(j, p)));
const partidoJugado = (j, p) => j.actual.find((x) => x.fecha === p.fecha && (x.rival === p.casa.tri || x.rival === p.fuera.tri));
const antesDe = (j, p) => p ? j.actual.filter((x) => x.fecha < p.fecha) : j.actual;
const equiposEn = (p) => (p?.estado === "final" && D.equipos_antes[p.fecha]) || D.equipos;
const proximo = (j) => D.partidos.find((p) => pendiente(p) && (p.casa.tri === j.equipo || p.fuera.tri === j.equipo));
const cruce = (p, tri) => {
  const enCasa = p.casa.tri === tri;
  return { enCasa, rival: enCasa ? p.fuera.tri : p.casa.tri, descanso: (enCasa ? p.casa : p.fuera).descanso };
};
const contra = (p, tri) => { const c = cruce(p, tri); return `${c.enCasa ? "vs" : "en"} ${c.rival}`; };

const combi = crearCombinadas({ n1, n2, pct, pulsado });
const bajas = crearBajas({ datos: () => D, esc, n1, pulsado, foto, lesion, estadoLesion, noJuega, detalleLesion, partidoJugado, conResultado, contra, cuando: (p) => cuando(p), deCasa, espera: (j, p, m) => sim.espera(j, p, m), vista,
  dia: () => dia, ponerDia: (d) => { dia = d; }, dias: () => pildorasDias(), noEncontrado: () => noEncontrado() });
const ranking = crearRanking({ datos: () => D, esc, n1, pulsado, logo, diaCorto, pendiente, vista });
const equipos = crearEquipos({ datos: () => D, esc, n1, n2, pct, pulsado, logo, almacen, diaCorto, deDia, hora,
  partidoJugado, antesDe, conResultado, lesion, estadoLesion, detalleLesion, pintar: () => repintarPartido(), combinada: (p) => combinadaDePartido(p), suben: bajas.suben, vuelven: bajas.vuelven, eraSuyo: bajas.eraSuyo });

const sim = crearSimulador({ datos: () => D, esc, n1, n2, pct, pulsado, opcion, logo, foto, lesion, estadoLesion, almacen, estimada, antesDe, sinEmpezar, conResultado, partidoJugado, equiposEn, eraSuyo: bajas.eraSuyo, hora, diaLocal, MERCADOS, vista,
  dia: () => dia, ponerDia: (d) => { dia = d; }, dias: () => pildorasDias(), repintar: () => repintarPartido(), noEncontrado: () => noEncontrado() });

const seguir = crearSeguir({ datos: () => D, esc, n1, n2, pct, pulsado, foto, lesion, conResultado, partidoJugado, contra, cuando: (p) => cuando(p), deCasa, sim, bajas, vista,
  dia: () => dia, ponerDia: (d) => { dia = d; }, dias: () => pildorasDias(), noEncontrado: () => noEncontrado() });

const enFutbol = () => location.hash.startsWith("#/futbol");
const selectorDeporte = (actual) => `<div class="segmento deporte" role="group" aria-label="Deporte">${[["nba", "🏀 NBA"], ["futbol", "⚽ Fútbol"]].map(([k, t]) => `<button data-deporte="${k}" data-foco="dep-${k}" ${pulsado(k === actual)}>${t}</button>`).join("")}</div>`;
const futbol = crearFutbol({ esc, n1, n2, pct, pulsado, opcion, deDia, diaCorto, hora, diaLocal, sinTildes, aNumero, almacen, vista, combi,
  leer: (nombre) => leerDatos(pedirContrasena, nombre), repintar: () => repintarPartido(), selector: selectorDeporte });

async function cargar() {
  const crudo = await leerDatos(pedirContrasena);
  if (!crudo) return false;
  D = preparar(crudo);
  if (!dia || !D.dias.includes(dia)) dia = (D.partidos.find(pendiente) ?? D.partidos.at(-1))?.fecha;
  almacen.limpiar();
  if (futbol.datos()) await futbol.recargar();
  return true;
}
// Cada deporte se actualiza por su cuenta: se mira la fecha del que está en pantalla.
const fechaDatos = () => (enFutbol() && futbol.datos()?.actualizado) || D.actualizado;
const huella = () => D && [D.actualizado, ...futbol.fechas()].join();
function pintarPie() {
  const f = new Date(fechaDatos());
  $("#fecha-datos").textContent = `Actualizado: ${f.toLocaleDateString("es-ES", { day: "numeric", month: "short" })}, ${hora(f)}`;
  $("#fuentes")?.replaceChildren(enFutbol() ? "Datos de ESPN y de la Federación Española de Fútbol." : "Datos de ESPN.");
}

/* ---------- avisos ---------- */
const aviso = { fijo: "", pasajero: "" }; // el pasajero se quita al cambiar de página
function avisar(texto, pasajero = false) {
  if (!pasajero) aviso.fijo = texto || "";
  aviso.pasajero = pasajero ? texto : "";
  pintarAviso();
}
// En internet los datos los sube GitHub varias veces al día: si llevan horas sin cambiar, se dice.
function avisoDatos() {
  if (!D) return "";
  const horas = (Date.now() - Date.parse(fechaDatos())) / 3600e3;
  if (enInternet && horas >= 8) return `Datos de hace ${horas < 48 ? `${Math.round(horas)} horas` : `${Math.round(horas / 24)} días`}. Deberían renovarse solos varias veces al día: puede que algo haya fallado en GitHub.`;
  return enFutbol() ? "" : D.avisos.join(" ");
}
function pintarAviso() {
  const texto = aviso.pasajero || aviso.fijo || avisoDatos(), a = $("#aviso");
  a.textContent = texto; a.hidden = !texto;
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function pedirContrasena(fallo) {
  vista.innerHTML = `<form class="acceso panel"><h1>Parquet</h1>
    <label class="campo">Contraseña<input type="password" name="clave" autocomplete="current-password" required></label>
    ${fallo ? '<p role="alert">Esa contraseña no es correcta. Prueba otra vez.</p>' : ""}
    <button class="boton">Entrar</button>
    <p class="gris peque">Se queda recordada en este dispositivo.</p></form>`;
  const formulario = $(".acceso"), campo = $("input", formulario);
  campo.focus();
  return new Promise((entrar) => formulario.addEventListener("submit", (e) => {
    e.preventDefault();
    const boton = $("button", formulario);
    boton.disabled = true; boton.textContent = "Abriendo…";
    entrar(campo.value.trim());
  }));
}

// Si el programa de internet ha cambiado desde que se abrió la página, se recarga; lo que mirabas se conserva.
async function programaNuevo() {
  const version = document.documentElement.dataset.version;
  if (!enInternet || !version) return false;
  try {
    const r = await fetch("version.txt", { cache: "no-cache" });
    const nueva = r.ok ? (await r.text()).trim() : version;
    // Una sola recarga por versión: si aun así sigue la vieja, no se entra en un bucle.
    if (!nueva || nueva === version || sessionStorage.getItem("recargada") === nueva) return false;
    sessionStorage.setItem("recargada", nueva);
    await fetch(location.href.split("#")[0], { cache: "reload" }); // que el móvil no reutilice la página guardada
  } catch { return false; }
  location.reload();
  return true;
}
// Si el móvil ha mezclado archivos de dos versiones, algo falla al pintar: se recarga la buena.
addEventListener("error", (e) => { if (e.error) programaNuevo(); });
// En internet aquí solo se puede mirar si GitHub ha subido algo más nuevo.
async function buscarNuevos() {
  const boton = $("#actualizar"), antes = huella();
  boton.disabled = true; boton.textContent = "Buscando…";
  try {
    if (await programaNuevo()) return;
    await cargar();
    repintarPartido();
    avisar(antes === huella() ? "Ya tienes lo último. Los datos se renuevan solos varias veces al día." : "", true);
  } catch { avisar("No se han podido buscar datos nuevos. Comprueba tu conexión.", true); }
  finally { boton.disabled = false; boton.textContent = "Actualizar"; }
}

async function esperarActualizacion() {
  const boton = $("#actualizar");
  boton.disabled = true; boton.textContent = "Actualizando…";
  const antes = huella();
  try {
    let e;
    do {
      await esperar(1500);
      e = await (await fetch("api/estado")).json();
      if (!D && e.hay_datos && await cargar()) pintar(); // la primera vez, la NBA está lista mucho antes que el fútbol
    } while (e.actualizando);
    if (await cargar() && antes !== huella()) repintarPartido();
    avisar(e.error);
    if (!e.error && antes && antes === huella()) avisar("Ya tenías los últimos datos.", true);
  } catch {
    avisar("No hay conexión con el ordenador. Comprueba que la app está abierta allí y que usas la misma Wi-Fi.");
  } finally { boton.disabled = false; boton.textContent = "Actualizar"; }
}
$("#actualizar").addEventListener("click", async () => {
  if (enInternet) { if (D) buscarNuevos(); return; }
  try { await fetch("api/actualizar", { method: "POST" }); } catch { /* lo avisa la espera */ }
  esperarActualizacion();
});

/* ---------- partidos ---------- */
const SIN_PARTIDOS = '<p class="vacio">No hay partidos de la NBA estos días.</p>';
const pildorasDias = () => `<div class="tira" role="group" aria-label="Día">${D.dias.map((d) => {
  const n = D.partidos.filter((p) => p.fecha === d).length;
  return `<button class="pildora" data-dia="${d}" ${pulsado(d === dia)}>${esc(deDia(d, { weekday: "short", day: "numeric", month: "short" }))}<small>${n} ${n === 1 ? "partido" : "partidos"}</small></button>`;
}).join("")}</div>`;

const cuando = (p) => p.estado === "final" ? "<b>Final</b>" : p.estado === "aplazado" ? "<b>Aplazado</b>"
  : pendiente(p) ? (p.estado === "directo" ? "<b>En juego</b>" : `<b>${hora(p.utc)}</b>`) : "<b>Resultado pendiente</b>";

function resumenCumplidas(p) {
  if (!conResultado(p)) return "";
  const c = contarCumplidas(calcularTendencias([p], POR_DEFECTO).lista);
  return c.total ? `<div class="gris peque"><span class="sello bien">✓ ${c.si}</span> de ${c.total} tendencias de jugadores</div>` : "";
}

function vistaPartidos() {
  const fila = (p, lado) => {
    const e = D.equipos[p[lado].tri];
    const derecha = p.estado === "final" ? `<span class="marcador num">${p[lado].puntos}</span>`
      : `<span class="num">${e ? e.balance.join("-") : ""}</span>`;
    return `<div class="equipo">${logo(p[lado].tri)}<span>${esc(e?.nombre ?? p[lado].tri)}</span>${derecha}</div>`;
  };
  vista.innerHTML = `<div class="cabecera portada">${selectorDeporte("nba")}<h1>Partidos</h1><p class="gris peque">Horas de tu zona. Las de madrugada son del día siguiente.</p></div>
    ${D.dias.length ? `${pildorasDias()}<p class="ir-combi siete"><a class="boton" href="#/seguir">Jugadores a&nbsp;seguir</a> <a class="boton" href="#/racha">🔥 En racha</a> <a class="boton" href="#/triples">🎯 Triples</a> <a class="boton" href="#/bajas">Efecto baja</a> <a class="boton" href="#/equipos">Equipos</a> <a class="boton" href="#/combinadas">Combinadas</a> <a class="boton" href="#/simulador">Simulador</a></p>` : SIN_PARTIDOS}
    <div class="partidos">${D.partidos.filter((p) => p.fecha === dia).map((p) => `
      <a class="partido" href="#/partido/${p.id}">
        <div class="hora"><span>${cuando(p)}${p.estado === "previo" ? ` · ${esc(diaLocal(p.utc))}` : ""}</span><span>${esc(p.etiqueta)}</span></div>
        ${fila(p, "fuera")}${fila(p, "casa")}
        ${equipos.resumenTarjeta(p)}${resumenCumplidas(p)}
      </a>`).join("")}</div>`;
}

function tendenciasDelPartido(p) {
  const { lista } = calcularTendencias([p], { ...POR_DEFECTO, orden: "cumplidas" });
  const c = contarCumplidas(lista);
  return c.total ? `<section class="bloque"><h2>Jugadores: se cumplieron ${c.si} de ${c.total} tendencias</h2><div class="lista">${lista.map(filaTendencia).join("")}</div></section>` : "";
}

function repintarPartido() {
  const foco = document.activeElement?.dataset?.foco, y = scrollY;
  pintar();
  scrollTo(0, y);
  if (foco) $(`[data-foco="${foco}"]`)?.focus({ preventScroll: true });
}

function vistaPartido(id, mercado) {
  const p = D.partidos.find((x) => x.id === id);
  if (!p) return noEncontrado();
  const jugado = conResultado(p);
  const tabla = (lado) => {
    const tri = p[lado].tri, e = { ...D.equipos[tri], ...equiposEn(p)[tri] };
    const plantilla = D.jugadores.filter((j) => j.equipo === tri && (jugado ? partidoJugado(j, p) : j.actual.length && j.minutos >= 8))
      .map((j) => [j, jugado ? [partidoJugado(j, p)] : j.actual]).sort((a, b) => media(b[1].map((x) => x.min)) - media(a[1].map((x) => x.min)));
    const m = (l, c) => n1(media(l.map((x) => x[c])));
    return `<section class="panel"><div class="equipo">${logo(tri)}<h2 style="margin:0">${esc(e.nombre ?? tri)}</h2><span>${lado === "casa" ? "Local" : "Visitante"}</span></div>
      <p class="gris peque">${e.defensa ? `Ritmo ${n1(e.ritmo)} (${e.ritmo_puesto}.º) · permite ${n1(e.defensa.todos.pts[0])} puntos (${puestoDefensa(e.defensa.todos.pts[1])})` : "Todavía no ha jugado esta temporada"}${p[lado].descanso === 0 && p.estado === "previo" ? " · jugó ayer" : ""}</p>
      <div class="tabla"><table><thead><tr><th>${jugado ? "En este partido" : "Media por partido"}</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>3PT</th><th title="Dobles-dobles">DD</th></tr></thead><tbody>
      ${plantilla.map(([j, l]) => `<tr><td><a href="#/jugador/${j.id}/pts${jugado ? `/mas/${p.id}` : ""}">${esc(j.nombre)}</a> ${jugado ? "" : lesion(j, p)}</td><td>${m(l, "min")}</td><td class="clave">${m(l, "pts")}</td><td>${m(l, "reb")}</td><td>${m(l, "ast")}</td><td>${m(l, "tri")}</td><td>${jugado ? (valor(l[0], "dd") >= 10 ? "Sí" : "") : l.filter((x) => valor(x, "dd") >= 10).length || ""}</td></tr>`).join("")}
      </tbody></table></div></section>`;
  };
  vista.innerHTML = `<button class="volver" data-volver="#/partidos">‹ Volver</button>
    <div class="cabecera portada"><h1>${esc(D.equipos[p.fuera.tri]?.corto ?? p.fuera.tri)} en ${esc(D.equipos[p.casa.tri]?.corto ?? p.casa.tri)}</h1>
    <p class="gris">${p.estado === "previo" ? `${esc(diaLocal(p.utc))}, ${hora(p.utc)}` : p.estado === "final" ? `Final: ${p.fuera.puntos}-${p.casa.puntos}` : cuando(p)} · ${esc(p.pabellon)}</p></div>
    <div class="atajos${p.estado === "aplazado" ? "" : p.est && sinEmpezar(p) ? " seis" : " cinco"}">${p.estado === "aplazado" ? "" : `<a class="boton" href="#/seguir/${p.id}">Jugadores a&nbsp;seguir${seguir.cuantos(p) ? `<small class="hay">${seguir.cuantos(p)}</small>` : "<small>nadie destaca</small>"}</a>
      <a class="boton" href="#/racha/${p.id}">🔥 En racha${seguir.cuantosRacha(p) ? `<small class="hay">${seguir.cuantosRacha(p)}</small>` : "<small>nadie ahora</small>"}</a>
      <a class="boton" href="#/triples/${p.id}">🎯 Triples${seguir.cuantosTriples(p) ? `<small class="hay">${seguir.cuantosTriples(p)}</small>` : `<small>nadie en racha de ${seguir.A.nivel}+</small>`}</a>
      <a class="boton" href="#/bajas/${p.id}">Efecto baja${bajas.cuantos(p) ? `<small class="hay">${bajas.cuantos(p)}</small>` : "<small>sin bajas clave</small>"}</a>`}
      <button class="boton" data-ver-tendencias="${p.id}">Tendencias<small>de jugadores</small></button>
      ${p.est && sinEmpezar(p) ? `<a class="boton simular" href="#/simulador/${p.id}">Simular<small>este partido</small></a>` : ""}</div>
    ${equipos.html(p, mercado)}
    ${jugado ? tendenciasDelPartido(p) : ""}
    <h2 class="titulo-bloque">Jugadores</h2>
    <div class="duo">${tabla("fuera")}${tabla("casa")}</div>`;
  if (p.est) equipos.graficos();
}

/* ---------- tendencias ---------- */
const POR_DEFECTO = { mercado: "", lado: "", sede: "todas", rachaMin: 7, minutos: 20, orden: "racha",
  unaPorJugador: true, sinBajas: true, sinDudas: false, soloMias: false, texto: "" };

// Cada tendencia usa solo partidos anteriores al que se juzga; el resultado real se mira aparte.
function calcularTendencias(partidos, f) {
  const texto = sinTildes(f.texto.trim());
  const mercados = f.mercado ? [f.mercado] : Object.keys(MERCADOS);
  const lados = f.lado ? [f.lado] : ["mas", "menos"];
  const guardadas = almacen.leer();
  let revisadas = 0, azar = 0;
  const halladas = [];
  for (const partido of partidos) {
    if (partido.estado === "aplazado") continue;
    const resuelto = conResultado(partido), equipos = equiposEn(partido);
    for (const j of D.jugadores) {
      if (j.equipo !== partido.casa.tri && j.equipo !== partido.fuera.tri) continue;
      const { enCasa, rival } = cruce(partido, j.equipo);
      if (f.sede !== "todas" && (f.sede === "casa") !== enCasa) continue;
      const jugado = resuelto ? partidoJugado(j, partido) : null;
      if (resuelto ? !jugado : f.sinBajas && noJuega(j, partido) || f.sinDudas && ["cuestionable", "duda"].includes(estadoLesion(j, partido))) continue;
      if (texto && !j.busqueda.includes(texto)) continue;
      const previos = antesDe(j, partido);
      const minutos = media(previos.map((p) => p.min)) ?? 0;
      for (const m of mercados) {
        const mia = guardadas[almacen.clave(partido, j, m)];
        if (f.soloMias ? !mia || !previos.length : minutos < f.minutos || previos.length < 10) continue;
        const valores = previos.map((p) => valor(p, m));
        const casa = deCasa(partido, j, m), linea = MERCADOS[m].fija ?? mia?.linea ?? casa?.[0] ?? lineaEstimada(valores);
        const temporada = aciertos(valores, linea, "mas");
        // En robos o tapones la línea mínima (0,5) puede quedar muy descompensada: no es una tendencia.
        // El doble-doble es sí o no: basta con que lo haga de vez en cuando.
        if (!mia && !casa && (esDD(m) ? temporada.tasa < 0.2 : temporada.tasa < 0.3 || temporada.tasa > 0.7)) continue;
        revisadas++;
        for (const lado of lados) {
          if (esDD(m) && lado === "menos" && !mia && temporada.tasa > 0.7) continue;
          const l10 = aciertos(valores.slice(0, 10), linea, lado);
          const minimo = Math.ceil((f.rachaMin / 10) * l10.total - 1e-9);
          const exitos = lado === "mas" ? temporada.si : temporada.total - temporada.si;
          if (l10.total && !resuelto) azar += probabilidadAzar(temporada.total, exitos, l10.total, minimo);
          if (f.soloMias ? l10.tasa < 0.5 && lados.length > 1 : !l10.total || l10.si < minimo) continue;
          if (f.soloMias && halladas.some((t) => t.j === j && t.m === m && t.partido === partido)) continue;
          const puesto = equipos[rival]?.defensa?.todos[m][1] ?? 15;
          const real = jugado ? valor(jugado, m) : null;
          halladas.push({ j, m, lado, linea, mia: Boolean(mia), cuota: casa?.[0] === linea ? casa[lado === "mas" ? 1 : 2] : null, partido, rival, enCasa, valores, l10, puesto, minutos,
            jugado, real, cumplida: real == null || real === linea ? null : (lado === "mas") === (real > linea),
            l5: aciertos(valores.slice(0, 5), linea, lado), l20: aciertos(valores.slice(0, 20), linea, lado),
            temp: aciertos(valores, linea, lado),
            ant: aciertos(j.anterior.map((p) => valor(p, m)), linea, lado),
            favor: lado === "mas" ? puesto : 31 - puesto,
            rareza: l10.total ? probabilidadAzar(temporada.total, exitos, l10.total, l10.si) : 1,
            difMin: media(previos.slice(0, 10).map((p) => p.min)) - minutos });
        }
      }
    }
  }
  // Primero las que ya tienen cuota y, entre ellas, las rachas que menos se explican por azar, dado cómo le va en toda la temporada.
  const fuerza = (a, b) => Boolean(b.cuota) - Boolean(a.cuota) || a.rareza - b.rareza || b.l10.tasa - a.l10.tasa || b.l5.tasa - a.l5.tasa;
  const orden = { racha: fuerza, rival: (a, b) => b.favor - a.favor || fuerza(a, b),
    minutos: (a, b) => b.minutos - a.minutos || fuerza(a, b),
    hora: (a, b) => a.partido.utc.localeCompare(b.partido.utc) || fuerza(a, b),
    cumplidas: (a, b) => (b.cumplida === true) - (a.cumplida === true) || fuerza(a, b) }[f.orden];
  let lista = halladas.sort(fuerza);
  if (f.unaPorJugador && !f.soloMias) {
    const vistos = new Set();
    lista = lista.filter((t) => !vistos.has(t.j.id) && vistos.add(t.j.id));
  }
  return { lista: [...lista].sort(orden), revisadas, azar, total: halladas.filter((t) => t.real == null).length,
    juzgadas: contarCumplidas(halladas) };
}
function contarCumplidas(lista) {
  const j = lista.filter((t) => t.cumplida != null);
  return { si: j.filter((t) => t.cumplida).length, total: j.length, esperadas: j.reduce((s, t) => s + t.temp.tasa, 0) };
}
const sello = (cumplida, jugado, m) => !jugado ? "" : cumplida == null ? `<span class="sello">= Justo en la línea: hizo ${loQueHizo(jugado, m)}</span>`
  : `<span class="sello ${cumplida ? "bien" : ""}">${cumplida ? "✓ Cumplida" : "✕ Fallada"}: hizo ${loQueHizo(jugado, m)}</span>`;

function fraseTendencia({ m, lado, linea, l10, valores, real }) {
  const nombre = MERCADOS[m].nombre.toLowerCase(), partidos = `en <b>${l10.si} de sus ${l10.total} ${real == null ? "últimos partidos" : "partidos anteriores"}</b>`;
  if (esDD(m)) return `${lado === "mas" ? "Hizo doble-doble" : "No hizo doble-doble"} ${partidos}`;
  return `${lado === "mas" ? "Superó" : "No llegó a"} ${n1(linea)} ${nombre} ${partidos} (media: ${n1(media(valores.slice(0, 10)))})`;
}
function filaTendencia(t) {
  const { j, m, lado } = t;
  const tasa = (nombre, a) => `<div>${pct(a.tasa)}<small>${nombre}</small></div>`;
  const notas = [`Rival: ${puestoDefensa(t.puesto)}`];
  const racha = seguidos(t.valores.map((v) => (lado === "mas" ? v > t.linea : v < t.linea))).actual;
  if (racha >= 3) notas.unshift(`${racha} seguidos`);
  if (Math.abs(t.difMin) >= 2) notas.push(`${t.difMin > 0 ? "+" : "−"}${n1(Math.abs(t.difMin))} min últimamente`);
  const porBaja = bajas.aviso(j, t.partido, m);
  return `<a class="tendencia ${t.cumplida ? "cumplida" : ""}" href="#/jugador/${j.id}/${m}/${lado}${t.real == null ? "" : `/${t.partido.id}`}">
    ${foto(j)}
    <div><div class="nombre">${esc(j.nombre)} ${t.real == null ? lesion(j, t.partido) : ""}</div>
      <div>${apuesta(m, lado, t.linea)} ${t.cuota ? `<b class="cuota num">${n2(t.cuota)}</b>` : ""} ${t.mia ? `<span class="etiqueta">${esDD(m) ? "Tu cuota" : "Tu línea"}</span>` : ""}</div>
      <div class="gris peque">${j.equipo} ${contra(t.partido, j.equipo)} · ${t.partido.estado === "final" ? "Final" : hora(t.partido.utc)}</div>${t.real == null && detalleLesion(j, t.partido) ? `<div class="gris peque">${esc(mayuscula(detalleLesion(j, t.partido)))}</div>` : ""}${sello(t.cumplida, t.jugado, m)}</div>
    <div class="racha"><div class="frase">${fraseTendencia(t)}</div>
      <div class="marcas ${lado}" aria-hidden="true">${t.valores.slice(0, 10).reverse().map((v) => `<i class="${(lado === "mas" ? v > t.linea : v < t.linea) ? "si" : ""}"></i>`).join("")}</div>
      <div class="gris peque">${notas.join(" · ")}${porBaja ? `<br><b class="por-baja">${porBaja.lado === lado ? "A favor" : "En contra"}: ${esc(porBaja.texto)}</b>` : ""}</div></div>
    <div class="tasas num">${tasa("Últ. 5", t.l5)}${tasa("Últ. 20", t.l20)}${tasa(D.temporada, t.temp)}${tasa(D.temporada_anterior, t.ant)}</div>
  </a>`;
}

function pintarLista() {
  const deEquipos = F.tipo === "equipos", soloMias = F.soloMias && !deEquipos;
  const elegidos = D.partidos.filter((p) => p.fecha === dia && (!F.partido || p.id === F.partido));
  const unico = F.partido && elegidos[0];
  const r = deEquipos ? equipos.tendencias(elegidos, F) : calcularTendencias(elegidos, F);
  const visibles = r.lista.slice(0, F.tope);
  const entero = (x) => Math.round(x).toLocaleString("es-ES");
  const c = r.juzgadas;
  $("#lista").innerHTML = (unico ? `<div class="solo-partido"><span>Solo <b>${esc(D.equipos[unico.fuera.tri]?.corto ?? unico.fuera.tri)} en ${esc(D.equipos[unico.casa.tri]?.corto ?? unico.casa.tri)}</b></span><button class="enlace" data-todos-partidos>Ver todos los partidos</button></div>` : "") +
    (c.total ? `<p class="azar"><b>Se cumplieron ${entero(c.si)} de ${entero(c.total)}</b> (${pct(c.si / c.total)})${soloMias ? "." : `. Por su media de la temporada, lo esperable era ${entero(c.esperadas)}.`}</p>` : "") +
    (r.revisadas && r.azar && !soloMias ? `<p class="azar"><b>${entero(r.total)} ${r.total === 1 ? "racha" : "rachas"}</b> de ${F.rachaMin}/10 o más entre ${entero(r.revisadas)} combinaciones. Por puro azar saldrían unas <b>${entero(r.azar)}</b>, así que una racha sola dice poco: mira también ${deEquipos ? "rival y bajas" : "minutos y rival"}.${deEquipos ? "" : " Probado en diciembre con cuotas reales: las rachas de 8 o más se repitieron el 52 % de las veces a cuota 1,78, y así se pierde dinero."}</p>` : "") +
    (visibles.length ? `<div class="lista">${visibles.map(deEquipos ? equipos.fila : filaTendencia).join("")}</div>` :
      `<p class="vacio">${soloMias ? "No has guardado ninguna línea para este día. Ponla desde la ficha de un jugador." : "Ninguna tendencia cumple estos filtros. Baja la racha mínima."}</p>`) +
    (r.lista.length > F.tope ? `<button class="boton mas-filas" data-mas-filas>Ver más (${r.lista.length - F.tope})</button>` : "");
}

function vistaTendencias() {
  const partidos = D.partidos.filter((p) => p.fecha === dia);
  if (F.partido && !partidos.some((p) => p.id === F.partido)) F.partido = "";
  const seg = (campo, opciones, nombre) => `<div class="segmento" role="group" aria-label="${nombre}">${opciones.map(([v, t, c = ""]) => `<button type="button" data-filtro="${campo}" data-valor="${v}" ${pulsado(F[campo] === v)}><span class="${c}">${t}</span></button>`).join("")}</div>`;
  const casilla = (campo, t) => `<label class="casilla"><input type="checkbox" data-filtro="${campo}"${F[campo] ? " checked" : ""}> ${t}</label>`;
  const eq = F.tipo === "equipos";
  if (eq && ["rival", "minutos"].includes(F.orden)) F.orden = "racha";
  if (!D.dias.length) { vista.innerHTML = `<div class="cabecera portada">${selectorDeporte("nba")}<h1>Tendencias</h1></div>${SIN_PARTIDOS}`; return; }
  vista.innerHTML = `<div class="cabecera portada">${selectorDeporte("nba")}<h1>Tendencias</h1><p class="gris peque">Con cuota, la línea es la de DraftKings, muy parecida a Bet365. Sin cuota, es una estimación nuestra.</p></div>
    <div class="segmento tipo" role="group" aria-label="Tipo"><button data-tipo="jugadores" ${pulsado(!eq)}>Jugadores</button><button data-tipo="equipos" ${pulsado(eq)}>Equipos</button></div>
    ${pildorasDias()}
    <div class="con-lateral">
      <details class="filtros"${matchMedia("(min-width: 861px)").matches || F.abierto ? " open" : ""}><summary>Filtros</summary><div class="grupo">
        ${eq ? `<label class="campo">Apuesta<select data-filtro="mercadoEq">${opcion("", "Todas", F.mercadoEq)}${Object.entries(MERCADOS_EQ).map(([k, t]) => opcion(k, t, F.mercadoEq)).join("")}</select></label>` : `<label class="campo">Jugador<input type="search" data-filtro="texto" value="${esc(F.texto)}" placeholder="Nombre"></label>
        <label class="campo">Estadística<select data-filtro="mercado">${opcion("", "Todas", F.mercado)}${Object.entries(MERCADOS).map(([k, m]) => opcion(k, m.nombre, F.mercado)).join("")}</select></label>
        <div class="campo">Lado${seg("lado", [["", "Ambos"], ["mas", nombreLado(F.mercado, "mas"), "lado"], ["menos", nombreLado(F.mercado, "menos"), "lado menos"]], "Lado")}</div>`}
        <label class="campo">Partido<select data-filtro="partido">${opcion("", "Todos", F.partido)}${partidos.map((p) => opcion(p.id, `${p.fuera.tri} en ${p.casa.tri} · ${hora(p.utc)}`, F.partido)).join("")}</select></label>
        <div class="campo">${eq ? "El equipo juega" : "El jugador juega"}${seg("sede", [["todas", "Todos"], ["casa", "En casa"], ["fuera", "Fuera"]], "Sede")}</div>
        <label class="campo"><span class="peque gris">Racha mínima: <output>${F.rachaMin} de 10</output></span><input type="range" min="6" max="10" value="${F.rachaMin}" data-filtro="rachaMin"></label>
        ${eq ? "" : `<label class="campo"><span class="peque gris">Minutos por partido: <output>${F.minutos} o más</output></span><input type="range" min="10" max="36" step="2" value="${F.minutos}" data-filtro="minutos"></label>`}
        <label class="campo">Ordenar por<select data-filtro="orden">${opcion("racha", "Racha más llamativa", F.orden)}${eq ? "" : opcion("rival", "Rival más favorable", F.orden) + opcion("minutos", "Más minutos", F.orden)}${opcion("hora", "Hora del partido", F.orden)}${opcion("cumplidas", "Cumplidas primero", F.orden)}</select></label>
        ${eq ? "" : `<div>${casilla("unaPorJugador", "Una por jugador")}${casilla("sinBajas", "Ocultar bajas")}${casilla("sinDudas", "Ocultar dudas")}${casilla("soloMias", "Solo mis líneas")}</div>`}
      </div></details>
      <div id="lista"></div>
    </div>`;
  pintarLista();
}

/* ---------- combinadas ---------- */
// Líneas seguras de los jugadores de un partido, con los datos de antes de jugarse. Fuera bajas y dudas.
function patasJugadores(p) {
  const nivel = combi.A.nivel;
  p.patas ??= {};
  if (p.patas[nivel] || p.estado === "aplazado") return p.patas[nivel] ?? [];
  const resuelto = conResultado(p), { mas, menos } = seguir.estudio(p), sale = new Map([...mas, ...menos].flatMap((s) => [s.m, ...s.otras].map((m) => [`${s.j.id}|${m}`, s]))), calor = seguir.calor(p);
  p.patas[nivel] = D.jugadores.filter((j) => j.equipo === p.casa.tri || j.equipo === p.fuera.tri).flatMap((j) => {
    const jugado = resuelto ? partidoJugado(j, p) : null, previos = antesDe(j, p);
    if (resuelto ? !jugado : noJuega(j, p) || ["cuestionable", "duda"].includes(estadoLesion(j, p))) return [];
    if (previos.length < 15 || media(previos.map((x) => x.min)) < 20) return [];
    return MERCADOS_COMBI.flatMap((m) => {
      const destaca = sale.get(`${j.id}|${m}`);
      if (destaca && !destaca.sube) return []; // esperamos menos de lo suyo: no se apuesta a que haga más
      const valores = previos.map((x) => valor(x, m)), casa = p.cuotas?.jug;
      const s = casa && Object.keys(casa).length ? casa[j.id]?.[m] && lineaConCuota(valores, m, casa[j.id][m], nivel) : lineaSegura(valores, m);
      if (!s) return [];
      const nombre = MERCADOS[m].nombre.toLowerCase(), porBaja = bajas.aviso(j, p, m);
      const detalle = `${j.equipo} ${contra(p, j.equipo)} · ${cuando(p)}<br>La superó en ${s.si} de ${s.n} y en ${s.l10} de los 10 últimos`, enContra = porBaja?.lado === "menos" ? `<br><b class="por-baja">En contra: ${esc(porBaja.texto)}</b>` : "", con = (t) => `${detalle}<br><b class="por-baja">${t}</b>${enContra}`;
      return [{ ...s, partido: p.id, jugador: j.id, seguir: destaca?.fuerza ?? 0, racha: calor.get(`${j.id}|${m}`) ?? 0, porSeguir: () => con(seguir.motivos(p, { ...destaca, m })), porRacha: () => con(`🔥 ${n1(media(valores.slice(0, 5)))} en sus 5 últimos (de media, ${n1(media(valores))})`), cumplida: jugado ? valor(jugado, m) > s.linea : null, hizo: jugado ? `Hizo ${valor(jugado, m)}` : "",
        enlace: `#/jugador/${j.id}/${m}/mas${jugado ? `/${p.id}` : ""}`, imagen: foto(j), nombre: esc(j.nombre), apuesta: `Más de ${n1(s.linea)} ${nombre}`,
        detalle: detalle + enContra }];
    });
  });
  return p.patas[nivel];
}
function pataGanador(p, minimo) {
  if (!p.est || p.estado === "aplazado") return [];
  const suyo = favoritoCasa(p.cuotas?.gana), nuestro = equipos.favorito(p), f = suyo ? { tri: p[suyo.lado].tri, prob: suyo.q } : nuestro;
  if (suyo && minimo && suyo.cuota < 1.2) return []; // no compensa
  const lado = p.casa.tri === f.tri ? "casa" : "fuera", otro = lado === "casa" ? "fuera" : "casa", final = p.estado === "final";
  return f.prob < minimo ? [] : [{ q: f.prob, cuota: suyo?.cuota, aumenta: true, partido: p.id, cumplida: final ? p[lado].puntos > p[otro].puntos : null, hizo: final ? `${p[lado].puntos > p[otro].puntos ? "Ganó" : "Perdió"} ${p[lado].puntos}-${p[otro].puntos}` : "",
    enlace: `#/partido/${p.id}/ganador`, imagen: `<span class="foto escudo">${logo(f.tri)}</span>`, nombre: esc(D.equipos[f.tri]?.corto ?? f.tri), apuesta: "Gana",
    detalle: `${contra(p, f.tri)} · ${cuando(p)}<br>Nuestra estimación: ${pct(nuestro.tri === f.tri ? nuestro.prob : 1 - nuestro.prob)}` }];
}
const partidosDel = (d) => D.partidos.filter((p) => p.fecha === d);
const diasAntes = () => D.dias.filter((d) => d < dia && partidosDel(d).every((p) => p.estado === "aplazado" || conResultado(p)));
const tamanos = (...l) => l.map((n) => [n, String(n)]);
const POCOS = "Todavía no hay bastantes jugadores con una línea segura (hacen falta 15 partidos esta temporada).";

function combinadaDePartido(p) {
  const de = (x) => (n) => elegir(patasJugadores(x), n, "jugador");
  const otros = D.partidos.filter((x) => x.fecha < p.fecha && conResultado(x));
  return `<div class="combi-partido">${combi.niveles()}${combi.tarjeta({ titulo: "Combinada de este partido", campo: "partido", tamanos: tamanos(2, 3, 4, 5), patasDe: de(p),
    texto: "Líneas que cada jugador supera a menudo. Sin bajas ni dudas.", vacio: POCOS, cuales: "partidos",
    previas: (n) => otros.map((x) => de(x)(n)).filter((l) => l.length === n) })}
    <p class="gris peque">${NOTA_COMBI}</p><p class="ir-combi"><a class="boton" href="#/combinadas">Ver las combinadas de todo el día</a></p></div>`;
}
function vistaCombinadas() {
  const cabecera = `<div class="cabecera portada">${selectorDeporte("nba")}<h1>Combinadas</h1><p class="gris peque">Se rehacen solas si cambian las bajas: míralas cerca de la hora.</p></div>`;
  if (!D.dias.length) { vista.innerHTML = cabecera + SIN_PARTIDOS; return; }
  // Con la noche empezada, se puede elegir entre los partidos que quedan y todos los del día.
  const quedan = partidosDel(dia).filter(sinEmpezar), aMedias = quedan.length && quedan.length < partidosDel(dia).filter((p) => p.estado !== "aplazado").length;
  const suyos = (d) => (d === dia && aMedias && combi.A.cuandoN === "queda" ? quedan : partidosDel(d));
  const jugadores = (d, n, por = 1) => elegir(suyos(d).flatMap(patasJugadores), n, "partido", por), ganadores = (d, n, minimo = 0.6) => elegir(suyos(d).flatMap((p) => pataGanador(p, minimo)), n, "partido");
  // Los que más se salen de su media, y los que vienen más en racha. Uno a uno aciertan lo mismo que los demás (75 %).
  const especiales = (cual, motivo) => (d, n) => elegir(suyos(d).flatMap(patasJugadores).filter((x) => x[cual]), n, "partido", 1, (a, b) => b[cual] - a[cual]).map((x) => ({ ...x, detalle: x[motivo]() }));
  const aSeguir = especiales("seguir", "porSeguir"), enRacha = especiales("racha", "porRacha");
  const solo = suyos(dia).length === 1 && "Solo hay un partido: mira su combinada en «Por partido»."; // no hay nada que juntar
  const previas = (f) => (n) => diasAntes().map((d) => f(d, n)).filter((l) => l.length === n);
  const porPartido = suyos(dia).map((p) => [p, elegir(patasJugadores(p), 3, "jugador")]).filter(([, l]) => l.length === 3);
  vista.innerHTML = `${cabecera}${pildorasDias()}
    <div class="tipo-f">${combi.selector("ver", [["dia", "Del día"], ["grandes", "🤪 Grandes"], ["partido", "Por partido"]], "Qué combinadas")}</div>
    ${aMedias ? `<div class="tipo">${combi.selector("cuandoN", [["queda", "Lo que queda"], ["todo", "Todo el día"]], "Qué partidos")}</div>` : ""}
    <p class="azar">${NOTA_COMBI}</p>
    ${combi.niveles()}
    ${combi.A.ver !== "dia" ? "" : `<div class="duo bloque">
      ${combi.tarjeta({ titulo: "Jugadores del día", texto: "Cada uno de un partido distinto. Sin bajas ni dudas.", campo: "jug", tamanos: tamanos(2, 3, 4, 5, 6), patasDe: (n) => jugadores(dia, n), previas: previas(jugadores), vacio: solo || POCOS })}
      ${combi.tarjeta({ titulo: "Jugadores a seguir", texto: `Los que más pueden pasar de lo suyo, cada uno de un partido distinto. Sin bajas ni dudas. <a href="#/seguir"><u>Ver quiénes son y por qué</u></a>`, campo: "seg", tamanos: tamanos(2, 3, 4, 5, 6), patasDe: (n) => aSeguir(dia, n), previas: previas(aSeguir), vacio: solo || "Este día no hay al menos dos con una línea que compense." })}
      ${combi.tarjeta({ titulo: "🔥 En racha", texto: `Los que vienen más calientes, cada uno de un partido distinto. Primero, los que tienen el partido a favor. Sin bajas ni dudas. <a href="#/racha"><u>Ver quiénes son</u></a>`, campo: "rac", tamanos: tamanos(2, 3, 4, 5, 6), patasDe: (n) => enRacha(dia, n), previas: previas(enRacha), vacio: solo || "Este día no hay al menos dos en racha con una línea que compense." })}
      ${combi.tarjeta({ titulo: "Ganadores del día", texto: "Solo favoritos con un 60 % o más.", campo: "gan", tamanos: tamanos(2, 3, 4), patasDe: (n) => ganadores(dia, n), previas: previas(ganadores), vacio: solo || "Este día no hay al menos dos favoritos claros, así que no merece la pena." })}
    </div>`}
    ${combi.A.ver !== "partido" ? "" : porPartido.length ? `<section class="bloque"><h2>Tres jugadores del mismo partido</h2><div class="combi-partidos">${porPartido.map(([p, l]) => `<a class="partido" href="#/partido/${p.id}/combinada"><div class="hora"><span>${cuando(p)}</span><b class="num">${pagan(l) ? `Paga ${n2(pagan(l))} · ` : ""}${pct(conjunta(l))}</b></div>
      <b>${esc(D.equipos[p.fuera.tri]?.corto ?? p.fuera.tri)} en ${esc(D.equipos[p.casa.tri]?.corto ?? p.casa.tri)}</b><div class="gris peque">${l.map((x) => `${x.nombre}: ${x.apuesta.toLowerCase()}`).join("<br>")}</div>${combi.estado(l)}</a>`).join("")}</div></section>` : `<p class="vacio">${POCOS}</p>`}
    ${combi.A.ver !== "grandes" ? "" : `<div class="duo bloque">${combi.tarjeta({ titulo: "🤪 Jugadores de todos los partidos", texto: "Jugadores de todos los partidos del día. Cuota alta, pero lo normal es que falle alguno.", campo: "loca", tamanos: [[1, "1 por partido"], [2, "2"], [3, "3"]],
      patasDe: (n) => jugadores(dia, 99, n), previas: (n) => diasAntes().map((d) => jugadores(d, 99, n)).filter((l) => l.length > 1), vacio: solo || POCOS })}
      ${combi.tarjeta({ titulo: "🤪 Todos los ganadores", texto: "El favorito de cada partido del día. Acertarlos todos es casi imposible.", campo: "todos", tamanos: [[99, ""]],
        patasDe: (n) => ganadores(dia, n, 0), previas: () => diasAntes().map((d) => ganadores(d, 99, 0)).filter((l) => l.length > 1), vacio: solo || "Este día no hay al menos dos partidos con pronóstico." })}</div>`}`;
}

/* ---------- ficha ---------- */
const PERIODOS = [["5", "Últ. 5"], ["10", "Últ. 10"], ["20", "Últ. 20"], ["temp", null], ["ant", null]];

let companeroPedido = null; // desde «Efecto baja», la ficha se abre solo con los partidos sin ese compañero (o con él)
document.addEventListener("click", (e) => { const a = e.target.closest?.("a[data-companero]"); if (a) companeroPedido = a.dataset.companero.split("|"); }, true);

function abrirFicha(id, mercado, lado, idPartido) {
  const j = D.porId.get(Number(id));
  if (!j) return noEncontrado();
  if (!MERCADOS[mercado]) mercado = "pts";
  const mismo = ficha?.j.id === j.id;
  // Desde un partido ya jugado, la ficha se queda en lo que se sabía antes de él.
  const pasado = D.partidos.find((p) => p.id === idPartido && conResultado(p) && partidoJugado(j, p));
  const partido = pasado ?? proximo(j);
  const actual = antesDe(j, pasado);
  const guardada = almacen.obtener(partido, j, mercado), casa = deCasa(partido, j, mercado);
  const previa = mismo ? ficha : fichaPrevia?.id === j.id ? fichaPrevia : {};
  const pedido = companeroPedido?.[0] === String(j.id) ? { companero: companeroPedido[1], periodo: "temp" } : {};
  companeroPedido = null;
  ficha = { sede: "todas", rival: "", minutos: 0, periodo: "10", companero: "", ...previa, ...pedido, j, partido, mercado,
    lado: lado === "menos" || lado === "mas" ? lado : (mismo ? ficha.lado : "mas"),
    actual, real: pasado ? partidoJugado(j, pasado) : null,
    linea: guardada?.linea ?? casa?.[0] ?? estimada(j, mercado, actual), casa,
    cuotas: guardada?.cuotas ?? {}, mia: Boolean(guardada) };
  pintarFicha();
}

function partidosDe(periodo) {
  const f = { sede: ficha.sede, rival: ficha.rival, minutos: ficha.minutos };
  const [que, otro] = ficha.companero.split(":"), a = D.porId.get(Number(otro));
  const conEl = (l, temporada) => (a ? l.filter((p) => bajas.reparto(ficha.j, a, temporada)[que].includes(p)) : l);
  const actual = filtrar(conEl(ficha.actual, "actual"), f), anterior = filtrar(conEl(ficha.j.anterior, "anterior"), f);
  if (periodo === "temp") return actual;
  if (periodo === "ant") return anterior;
  return [...actual, ...anterior].slice(0, Number(periodo));
}

function contexto() {
  const { j, mercado: m, lado, linea, partido, actual, real } = ficha;
  const equipos = equiposEn(partido);
  const vals = (l) => l.map((p) => valor(p, m));
  const frase = (l) => { const a = aciertos(vals(l), linea, lado); return `${a.si} de ${a.total} (${pct(a.tasa)})${esDD(m) ? "" : `, media ${n1(media(vals(l)))}`}`; };
  const items = [];
  if (!ficha.real && estadoLesion(j, partido)) {
    const t = detalleLesion(j, partido) || (noJuega(j, partido) ? "sin fecha de vuelta" : "se confirma poco antes del partido");
    items.push([LESION[estadoLesion(j, partido)], mayuscula(t) + (parteDe(j, partido) ? `. Parte oficial de las ${hora(D.parte)}` : "")]);
  }
  const espera = partido && !(real ? false : noJuega(j, partido)) ? sim.espera(j, partido, m) : null;
  if (espera != null && actual.length) items.push([real ? "Lo que esperaba el simulador" : "Lo que espera el simulador", `${n1(espera)} ${MERCADOS[m].nombre.toLowerCase()}; su media, ${n1(media(vals(actual)))}`]);
  if (partido) items.push(...bajas.contexto(j, partido, m));
  if (actual.length) {
    const r = seguidos(vals(actual).map((v) => (lado === "mas" ? v > linea : v < linea)));
    items.push(["Partidos seguidos cumpliendo", `${r.actual} ahora; ${r.larga} como máximo esta temporada`]);
  }
  if (esDD(m) && actual.length) {
    const hechos = actual.filter((p) => valor(p, m) >= 10), formas = {};
    for (const p of hechos) {
      const clave = categorias(p).filter(([v]) => v >= 10).map(([, c]) => c).sort((a, b) => "pts reb ast rob tap".indexOf(a) - "pts reb ast rob tap".indexOf(b)).join(" + ");
      formas[clave] = (formas[clave] || 0) + 1;
    }
    if (hechos.length) items.push(["Cómo los consigue", Object.entries(formas).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join(" · ")]);
    items.push(["Se quedó a 1 o 2 de lograrlo", `${actual.filter((p) => [8, 9].includes(valor(p, m))).length} partidos esta temporada`]);
  }
  if (actual.length > 5) {
    if (!esDD(m)) items.push(["Forma", `Media de ${n1(media(vals(actual.slice(0, 5))))} en los últimos 5; ${n1(media(vals(actual)))} en la temporada`]);
    items.push(["Minutos", `${n1(media(actual.slice(0, 5).map((p) => p.min)))} en los últimos 5; ${n1(media(actual.map((p) => p.min)))} en la temporada`]);
  }
  if (partido) {
    const { enCasa, rival, descanso } = cruce(partido, j.equipo);
    const sede = actual.filter((p) => Boolean(p.casa) === enCasa);
    if (sede.length) items.push([enCasa ? "En casa esta temporada" : "Fuera esta temporada", frase(sede)]);
    const duelos = [...actual, ...j.anterior].filter((p) => p.rival === rival);
    items.push([`Contra ${rival}, dos temporadas`, duelos.length ? frase(duelos) : "Sin partidos"]);
    const e = equipos[rival], g = j.pos[0];
    if (e?.defensa) {
      const nombre = MERCADOS[m].nombre.toLowerCase();
      items.push([`Defensa de ${rival}`, `Permite ${n1(e.defensa.todos[m][0])} ${nombre} por partido: ${puestoDefensa(e.defensa.todos[m][1])}`]);
      if (e.defensa[g]) items.push([`${rival} ante jugadores de su puesto (${POSICION[g].toLowerCase()})`, `${n1(e.defensa[g][m][0])} por partido: ${puestoDefensa(e.defensa[g][m][1])}`]);
      const propio = equipos[j.equipo];
      if (propio?.ritmo) items.push(["Ritmo (posesiones por partido)", `${j.equipo} ${n1(propio.ritmo)} (${propio.ritmo_puesto}.º) · ${rival} ${n1(e.ritmo)} (${e.ritmo_puesto}.º)`]);
    }
    if (descanso != null) items.push(["Descanso", descanso <= 0 ? "Su equipo juega dos días seguidos" : `${descanso} ${descanso === 1 ? "día" : "días"} entre partidos`]);
  }
  return items.map(([t, v]) => `<li><b>${esc(t)}</b>${esc(v)}</li>`).join("");
}

function veredicto() {
  const cuota = ficha.cuotas[ficha.lado];
  if (!cuota) return `<p class="gris peque">Escribe la cuota de tu casa y te digo qué porcentaje de acierto necesitas para no perder dinero.</p>`;
  const nec = necesario(cuota);
  const dato = (periodo, nombre) => { const a = aciertos(partidosDe(periodo).map((p) => valor(p, ficha.mercado)), ficha.linea, ficha.lado); return a.total ? `${nombre}: ${pct(a.tasa)} (${a.si} de ${a.total})` : ""; };
  const datos = [dato("temp", `Temporada ${D.temporada}`), dato("ant", `Temporada ${D.temporada_anterior}`)].filter(Boolean);
  return `<p class="veredicto"><b>Necesitas acertar el ${n1(nec * 100)} %</b><br><span class="gris">${datos.join("<br>")}</span></p>`;
}

function pintarFicha() {
  const foco = document.activeElement?.dataset?.foco;
  const { j, mercado: m, lado, linea, partido, periodo, actual, real } = ficha;
  const c = partido && cruce(partido, j.equipo);
  const elegidos = partidosDe(periodo), valores = elegidos.map((p) => valor(p, m));
  const nombres = { temp: D.temporada, ant: D.temporada_anterior };
  const hizo = real && valor(real, m);
  const rivales = [...new Set([...actual, ...j.anterior].map((p) => p.rival))].sort();
  const otros = bajas.companeros(j, partido), suma = MERCADOS[m].campos?.length > 1;
  if (ficha.companero && !otros.some((x) => ficha.companero.endsWith(`:${x.a.id}`))) { ficha.companero = ""; return pintarFicha(); }
  const conQuien = ficha.companero && `${ficha.companero.startsWith("sin") ? "sin" : "con"} ${esc(otros.find((x) => ficha.companero.endsWith(`:${x.a.id}`)).nombre)}`;
  vista.innerHTML = `<button class="volver" data-volver="#/tendencias">‹ Volver</button>
    <div class="ficha-cab portada">${foto(j)}<div><h1>${esc(j.nombre)} ${real ? "" : lesion(j, partido)}</h1>
      <p class="gris">${esc(D.equipos[j.equipo]?.nombre ?? j.equipo)} · ${esc(j.pos.split("-").map((x) => POSICION[x] ?? x).join(" / "))}</p>
      <p>${real ? `${c.enCasa ? "Recibió a" : "Visitó a"} ${esc(D.equipos[c.rival]?.nombre ?? c.rival)}, ${diaCorto(partido.fecha)}. Datos de antes del partido.` : partido ? `${c.enCasa ? "Recibe a" : "Visita a"} ${esc(D.equipos[c.rival]?.nombre ?? c.rival)}, ${esc(diaLocal(partido.utc))} a las ${hora(partido.utc)}` : "Sin partido en los próximos días"}</p></div></div>
    <div class="tira" role="group" aria-label="Estadística">${Object.entries(MERCADOS).map(([k, x]) => `<button class="pildora" data-mercado="${k}" data-foco="m-${k}" title="${x.nombre}" ${pulsado(k === m)}>${x.corto}</button>`).join("")}</div>
    <div class="ficha">
      <div>
        <section class="panel"><h2>${esDD(m) ? apuesta(m, lado) : `${esc(MERCADOS[m].nombre)}: <span class="lado ${lado}">${palabraLado(lado).toLowerCase()} de ${n1(linea)}</span>`}</h2>
          ${conQuien ? `<div class="solo-partido"><span>Solo partidos <b>${conQuien}</b></span><button class="enlace" data-sin-companero>Ver todos</button></div>` : ""}
          <div class="periodos" role="group" aria-label="Periodo">${PERIODOS.map(([k, t]) => { const a = aciertos(partidosDe(k).map((p) => valor(p, m)), linea, lado); return `<button data-periodo="${k}" data-foco="p-${k}" ${pulsado(k === periodo)}><small>${t ?? nombres[k]}</small><b>${pct(a.tasa)}</b><small class="num">${a.si}/${a.total}</small></button>`; }).join("")}</div>
          ${valores.length ? `<div class="resumen">${esDD(m) ? "<span>Su segunda mejor estadística en cada partido: con 10 hay doble-doble.</span>" : `<span>Media <b>${n1(media(valores))}</b></span><span>Mediana <b>${n1(mediana(valores))}</b></span>`}<span>Minutos <b>${n1(media(elegidos.map((p) => p.min)))}</b></span></div>
          <div class="grafico" id="grafico"></div>
          <div class="leyenda"><span class="lado">${esDD(m) ? "Doble-doble" : "Por encima de la línea"}</span><span class="lado menos">${esDD(m) ? "No llegó" : "Por debajo"}</span>${suma ? `<span>De abajo arriba: ${MERCADOS[m].campos.map((c) => MERCADOS[c].nombre.toLowerCase()).join(", ").replace(/, ([^,]+)$/, " y $1")}</span>` : ""}</div>` : `<p class="vacio">Ningún partido cumple estos filtros.</p>`}
          <div class="filtros-ficha">
            <label class="campo">Sede<select data-ficha="sede" data-foco="sede">${opcion("todas", "Todas", ficha.sede)}${opcion("casa", "En casa", ficha.sede)}${opcion("fuera", "Fuera", ficha.sede)}</select></label>
            <label class="campo">Rival<select data-ficha="rival" data-foco="rival">${opcion("", "Todos", ficha.rival)}${rivales.map((r) => opcion(r, D.equipos[r]?.corto ?? r, ficha.rival)).join("")}</select></label>
            <label class="campo">Minutos jugados<select data-ficha="minutos" data-foco="minutos">${[0, 15, 20, 25, 30, 35].map((x) => opcion(x, x ? `${x} o más` : "Todos", ficha.minutos)).join("")}</select></label>
            ${otros.length ? `<label class="campo">Compañero<select data-ficha="companero" data-foco="companero">${opcion("", "Todos", ficha.companero)}${["sin", "con"].flatMap((k) => otros.map((x) => opcion(`${k}:${x.a.id}`, `${k === "sin" ? "Sin" : "Con"} ${x.nombre} (${x[k]})`, ficha.companero))).join("")}</select></label>` : ""}
          </div></section>
        ${m === "tri" ? seguir.niveles(j, partido, actual) : ""}
        <section class="panel"><h2>Partido a partido</h2><div class="tabla"><table><thead><tr><th>Partido</th><th>MIN</th><th>${MERCADOS[m].corto}</th>${m !== "pts" ? "<th>PTS</th>" : ""}<th>REB</th><th>AST</th><th>Tiros</th><th>3PT</th><th>TL</th><th>PÉR</th></tr></thead><tbody>
          ${elegidos.slice(0, 82).map((p) => `<tr><td>${diaCorto(p.fecha)} · ${p.casa ? "vs" : "en"} ${p.rival}</td><td>${p.min}</td><td class="clave"><span class="${valor(p, m) === linea ? "" : `lado ${valor(p, m) > linea ? "" : "menos"}`}">${esDD(m) ? (valor(p, m) > linea ? "Sí" : "No") : valor(p, m)}</span></td>${m !== "pts" ? `<td>${p.pts}</td>` : ""}<td>${p.reb}</td><td>${p.ast}</td><td>${p.tc}/${p.tc_int}</td><td>${p.tri}/${p.tri_int}</td><td>${p.tl}/${p.tl_int}</td><td>${p.per}</td></tr>`).join("")}
        </tbody></table></div></section>
      </div>
      <div class="lado-derecho">
        <section class="panel linea-panel">
          ${real ? `<p>${sello(hizo === linea ? null : (lado === "mas") === (hizo > linea), real, m)}</p>` : ""}
          <div class="segmento" role="group" aria-label="Lado">${["mas", "menos"].map((l) => `<button data-lado="${l}" data-foco="l-${l}" ${pulsado(l === lado)}><span class="lado ${l}">${nombreLado(m, l)}</span></button>`).join("")}</div>
          ${esDD(m) ? "" : `<div class="campo">Línea<div class="paso"><button data-paso="-1" data-foco="menos1" aria-label="Bajar la línea">−</button><input id="linea" data-foco="linea" inputmode="decimal" aria-label="Línea" value="${n1(linea)}"><button data-paso="1" data-foco="mas1" aria-label="Subir la línea">+</button></div></div>`}
          ${ficha.mia ? `<button class="enlace" data-estimada>${esDD(m) ? "Borrar la cuota" : ficha.casa ? "Volver a la línea de la casa" : "Volver a la línea estimada"}</button>` : esDD(m) ? "" : `<p class="gris peque">${ficha.casa ? "Línea de DraftKings." : "Línea estimada con su temporada."} Cámbiala por la de tu casa.</p>`}
          ${ficha.casa ? `<p class="peque">DraftKings, línea ${n1(ficha.casa[0])}: más, <b class="num">${n2(ficha.casa[1])}</b> · menos, <b class="num">${n2(ficha.casa[2])}</b></p>` : ""}
          <label class="campo">Cuota de «${nombreLado(m, lado)}»<input id="cuota" data-foco="cuota" inputmode="decimal" placeholder="Ej.: 1,90" value="${ficha.cuotas[lado] ? n2(ficha.cuotas[lado]) : ""}"></label>
          ${veredicto()}
        </section>
        <section class="panel"><h2>Contexto</h2><ul class="contexto">${contexto()}</ul></section>
      </div>
    </div>`;
  if (valores.length) dibujar(elegidos);
  if (foco) $(`[data-foco="${foco}"]`)?.focus({ preventScroll: true });
}

function dibujar(partidos) {
  const caja = $("#grafico");
  if (!caja) return;
  const { mercado: m, linea } = ficha;
  dibujarBarras(caja, [...partidos].reverse().map((p) => ({
    v: valor(p, m), cifra: valor(p, m), rival: p.rival, fecha: diaCorto(p.fecha), partes: MERCADOS[m].campos?.length > 1 ? MERCADOS[m].campos.map((c) => p[c]) : null,
    titulo: esc(`${diaCorto(p.fecha)}, ${p.rival}: ${valor(p, m)}`),
    globo: `<b>${esDD(m) ? `${valor(p, m) >= 10 ? "Doble-doble" : "Sin doble-doble"}: ${dosMejores(p)}` : `${valor(p, m)} ${esc(MERCADOS[m].nombre.toLowerCase())}`}</b><br>${esc(deDia(p.fecha, { day: "numeric", month: "short", year: "numeric" }))} · ${p.casa ? "vs" : "en"} ${p.rival} · ${p.gano ? "ganó" : "perdió"}<br>${p.min} min · ${p.pts} pts · ${p.reb} reb · ${p.ast} ast`,
  })), linea, { textoLinea: n1(linea) });
}

function guardarLinea(linea, cuotas = ficha.cuotas) {
  ficha.linea = Math.min(Math.max(linea, 0.5), 150);
  ficha.cuotas = cuotas;
  ficha.mia = Boolean(ficha.partido);
  almacen.guardar(ficha.partido, ficha.j, ficha.mercado, { linea: ficha.linea, cuotas });
  pintarFicha();
}

/* ---------- interacción ---------- */
const idPasado = () => (ficha.real ? ficha.partido.id : undefined);
const rutaFicha = (m, lado) => `#/jugador/${ficha.j.id}/${m}/${lado}${ficha.real ? `/${ficha.partido.id}` : ""}`;
vista.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.deporte) { location.hash = `${d.deporte === "futbol" ? "#/futbol" : "#"}/${["tendencias", "combinadas"].find((s) => location.hash.includes(s)) ?? "partidos"}`; return; }
  if (combi.clic(d) || sim.clic(d) || bajas.clic(d) || ranking.clic(d) || seguir.clic(d)) { const x = $(".tira")?.scrollLeft; repintarPartido(); if ($(".tira")) $(".tira").scrollLeft = x; return; }
  if (futbol.clic(d, b) || equipos.clic(d)) return;
  if ("todosPartidos" in d) { F.partido = ""; F.tope = 40; pintar(); }
  else if (d.tipo) { F.tipo = d.tipo; F.tope = 40; pintar(); $(`[data-tipo="${F.tipo}"]`).focus({ preventScroll: true }); }
  else if (d.dia) { dia = d.dia; F.tope = 40; const fija = location.hash.match(/^#\/(simulador|bajas|seguir|racha|triples)\//); if (fija) history.replaceState(null, "", `#/${fija[1]}`); const x = $(".tira").scrollLeft; pintar(); $(".tira").scrollLeft = x; $(`[data-dia="${dia}"]`)?.focus({ preventScroll: true }); }
  else if (d.volver) { if (history.length > 1 && navegado) history.back(); else location.hash = d.volver; }
  else if (d.verTendencias) { F.partido = d.verTendencias; F.tipo = "jugadores"; dia = D.partidos.find((p) => p.id === F.partido).fecha; location.hash = "#/tendencias"; }
  else if ("masFilas" in d) { F.tope += 40; pintarLista(); }
  else if (d.filtro) {
    F[d.filtro] = d.valor;
    for (const x of b.parentElement.children) x.setAttribute("aria-pressed", x === b);
    F.tope = 40; pintarLista();
  }
  else if (d.mercado) { const x = $(".tira").scrollLeft; history.replaceState(null, "", rutaFicha(d.mercado, ficha.lado)); abrirFicha(ficha.j.id, d.mercado, ficha.lado, idPasado()); $(".tira").scrollLeft = x; }
  else if (d.periodo) { ficha.periodo = d.periodo; pintarFicha(); }
  else if ("sinCompanero" in d) { ficha.companero = ""; pintarFicha(); }
  else if (d.lado) { ficha.lado = d.lado; history.replaceState(null, "", rutaFicha(ficha.mercado, d.lado)); pintarFicha(); }
  else if (d.paso) guardarLinea(ficha.linea + Number(d.paso));
  else if ("estimada" in d) { almacen.guardar(ficha.partido, ficha.j, ficha.mercado, null); abrirFicha(ficha.j.id, ficha.mercado, ficha.lado, idPasado()); }
});
vista.addEventListener("change", (e) => {
  const t = e.target;
  if (sim.cambio(t)) { repintarPartido(); return; }
  if (futbol.cambio(t) || equipos.cambio(t, aNumero)) return;
  if (t.id === "linea") { const x = aNumero(t.value); if (x == null) pintarFicha(); else guardarLinea(Math.round(x * 4) / 4); }
  else if (t.id === "cuota") {
    const x = aNumero(t.value);
    guardarLinea(ficha.linea, { ...ficha.cuotas, [ficha.lado]: x > 1 ? x : undefined });
  }
  else if (t.dataset.ficha) { ficha[t.dataset.ficha] = t.dataset.ficha === "minutos" ? Number(t.value) : t.value; pintarFicha(); }
  else if (t.matches("select[data-filtro]")) { F[t.dataset.filtro] = t.value; F.tope = 40; if (t.dataset.filtro === "mercado") { vistaTendencias(); centrarTira(); $("[data-filtro=mercado]").focus({ preventScroll: true }); } else pintarLista(); }
});
vista.addEventListener("input", (e) => {
  const t = e.target, campo = t.dataset.filtro;
  if (futbol.entrada(t)) return;
  if (!campo || t.tagName !== "INPUT") return;
  F[campo] = t.type === "checkbox" ? t.checked : t.type === "range" ? Number(t.value) : t.value;
  if (campo === "rachaMin") $("output", t.parentElement).textContent = `${F.rachaMin} de 10`;
  if (campo === "minutos") $("output", t.parentElement).textContent = `${F.minutos} o más`;
  F.tope = 40; pintarLista();
});
vista.addEventListener("toggle", (e) => { if (e.target.matches(".filtros") && innerWidth <= 860) { F.abierto = e.target.open; futbol.abrirFiltros(e.target.open); } }, true);

const buscar = $("#buscar"), resultados = $("#resultados");
buscar.addEventListener("input", () => {
  const t = sinTildes(buscar.value.trim());
  const lista = t.length < 2 || !D ? [] : enFutbol() ? futbol.buscar(t) : D.jugadores.filter((j) => j.busqueda.includes(t)).sort((a, b) => b.minutos - a.minutos).slice(0, 8)
    .map((j) => ({ nombre: j.nombre, detalle: j.equipo, ruta: `#/jugador/${j.id}/pts` }));
  resultados.innerHTML = lista.map((x) => `<li><a href="${x.ruta}"><span>${esc(x.nombre)}</span><span class="gris">${esc(x.detalle)}</span></a></li>`).join("") || `<li class="gris peque" style="padding:9px 10px">Sin resultados</li>`;
  resultados.hidden = t.length < 2;
});
// En fútbol se busca en todas las ligas y copas: se cargan al tocar el buscador.
buscar.addEventListener("focus", async () => { if (enFutbol()) { await futbol.cargarTodas(); if (buscar.value) buscar.dispatchEvent(new Event("input")); } });
buscar.addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("a", resultados)?.click();
  if (e.key === "Escape") resultados.hidden = true;
});
document.addEventListener("click", (e) => { if (!e.target.closest(".buscador")) resultados.hidden = true; });

let anchoPrevio = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === anchoPrevio) return;
  anchoPrevio = innerWidth;
  if ($("#grafico")) dibujar(partidosDe(ficha.periodo));
  if ($("[data-grafico]")) equipos.graficos();
  futbol.redibujar();
});

/* ---------- rutas ---------- */
let navegado = false;
const posiciones = new Map();
let rutaPrevia = location.hash;
function centrarTira() {
  for (const tira of document.querySelectorAll(".tira")) {
    const activa = $("[aria-pressed=true]", tira);
    if (activa) tira.scrollLeft = activa.offsetLeft - tira.offsetLeft - 20;
  }
}
function noEncontrado() { vista.innerHTML = `<p class="vacio">No encuentro esa página. <a href="#/partidos"><u>Ver partidos</u></a></p>`; }
// Cada deporte tiene sus colores (ver estilos.css); aquí se elige cuál y se tiñe la barra del móvil.
function ambientar(deFutbol) {
  document.documentElement.dataset.deporte = deFutbol ? "futbol" : "nba";
  const color = getComputedStyle(document.documentElement).getPropertyValue("--pista").trim();
  for (const m of document.querySelectorAll("meta[name=theme-color]")) m.content = color;
}
function pintar() { // en fútbol devuelve una promesa: puede tener que cargar antes la liga
  if (!D) return;
  let listo;
  const partes = location.hash.replace(/^#\//, "").split("/").filter(Boolean), deFutbol = partes[0] === "futbol";
  if (deFutbol) partes.shift();
  const [seccion = "partidos", a, b, c, d] = partes;
  if (partes.length) try { localStorage.setItem("deporte", deFutbol ? "futbol" : "nba"); } catch { /* modo privado */ }
  ambientar(deFutbol);
  if (deFutbol) listo = futbol.pintar(partes);
  else if (seccion === "tendencias") vistaTendencias();
  else if (seccion === "combinadas") vistaCombinadas();
  else if (seccion === "jugador") abrirFicha(a, b, c, d);
  else if (seccion === "partido") vistaPartido(a, b);
  else if (seccion === "simulador") sim.pintar(a);
  else if (seccion === "bajas") bajas.pintar(a);
  else if (seccion === "seguir") seguir.pintar(a);
  else if (seccion === "racha") seguir.pintarRacha(a);
  else if (seccion === "triples") seguir.pintarTriples(a);
  else if (seccion === "equipos") ranking.pintar();
  else if (seccion === "partidos") vistaPartidos();
  else noEncontrado();
  centrarTira();
  for (const x of document.querySelectorAll("[data-nav]")) {
    const activo = x.dataset.nav === (seccion.startsWith("partido") || ["simulador", "bajas", "seguir", "racha", "triples", "equipos"].includes(seccion) ? "partidos" : seccion === "combinadas" ? seccion : "tendencias");
    if (activo) x.setAttribute("aria-current", "page"); else x.removeAttribute("aria-current");
    x.href = `${deFutbol ? "#/futbol" : "#"}/${x.dataset.nav}`;
  }
  pintarPie();
  pintarAviso();
  rutaPrevia = location.hash; // los botones de una página pueden cambiar su dirección
  if (!history.state?.visto) history.replaceState({ visto: true }, "");
  return listo;
}
let alturaActual = 0;
addEventListener("scroll", () => { alturaActual = scrollY; }, { passive: true });
addEventListener("hashchange", () => {
  posiciones.set(rutaPrevia, alturaActual);
  const vuelve = history.state?.visto; // página que ya habías abierto: se vuelve a la altura donde estabas
  navegado = true;
  aviso.pasajero = "";
  resultados.hidden = true; buscar.value = "";
  const listo = pintar();
  scrollTo(0, vuelve || /^#\/(futbol\/)?(partidos|tendencias|combinadas)/.test(location.hash) ? posiciones.get(location.hash) ?? 0 : 0);
  if (!vuelve) listo?.then(futbol.situar);
  vista.focus({ preventScroll: true });
});
document.addEventListener("visibilitychange", async () => {
  if (document.hidden || !D || await programaNuevo() || Date.now() - Date.parse(D.actualizado) < 30 * 60e3) return;
  const antes = huella();
  try {
    if (await cargar() && huella() !== antes) repintarPartido(); else pintarAviso();
  } catch { /* sin conexión: siguen los datos cargados */ }
});

/* ---------- arranque ---------- */
addEventListener("pagehide", recordarVista);
document.addEventListener("visibilitychange", () => { if (document.hidden) recordarVista(); });
for (const suceso of ["click", "change", "input", "hashchange"]) addEventListener(suceso, () => setTimeout(recordarVista));
const altura = recuperarVista();
try { if (!location.hash && localStorage.getItem("deporte") === "futbol") history.replaceState(null, "", "#/futbol/partidos"); } catch { /* modo privado */ }
rutaPrevia = location.hash;
programaNuevo(); // sin esperar: si hay versión nueva, se recarga enseguida
try {
  if (await cargar()) { await pintar(); if (altura != null) scrollTo(0, altura); else futbol.situar(); }
  else {
    vista.innerHTML = `<p class="vacio">Descargando los datos por primera vez. Tarda menos de un minuto…</p>`;
    await esperarActualizacion();
  }
  if (!enInternet) {
    const e = await (await fetch("api/estado")).json();
    if (e.actualizando) esperarActualizacion(); else if (e.error) avisar(e.error);
  }
} catch (error) {
  console.error(error);
  vista.innerHTML = `<p class="vacio">No se ha podido abrir la app. ${enInternet ? "Comprueba tu conexión y recarga." : "Comprueba que sigue abierta en el ordenador y recarga."}</p>`;
}
