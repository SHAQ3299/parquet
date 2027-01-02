// Fútbol: partidos, goleadores, rachas y fichas de cinco ligas y las tres copas europeas. Los datos los prepara futbol.py.
import { aciertos, media, lineaEstimada, necesario, probabilidadAzar, filtrar, seguidos } from "./calculo.js?v=79cd046f38";
import { dibujarBarras } from "./grafico.js?v=79cd046f38";
import { conjunta, elegir, favoritoCasa, pagan, NOTA_COMBI } from "./combinadas.js?v=79cd046f38";
import { NO_COINCIDEN } from "./equipos.js?v=79cd046f38";
import { crearSimuladorFutbol } from "./simfutbol.js?v=79cd046f38";

export const LIGAS = { primera: "Primera", segunda: "Segunda", premier: "Premier", seriea: "Serie A", bundesliga: "Bundesliga",
  champions: "Champions", europa: "Europa League", conference: "Conference" };
const FASES = { "league-phase": "Fase de liga", "knockout-round-playoffs": "Dieciseisavos", "round-of-16": "Octavos de final", quarterfinals: "Cuartos de final", semifinals: "Semifinales", final: "Final" };

// Apuestas de jugador. Las de "si" son sí o no; el resto lleva línea.
const JUG = {
  goles: { nombre: "Marca gol", corto: "Gol", uno: "gol", varios: "goles", si: true, de: (p) => p.goles },
  asis: { nombre: "Da asistencia", corto: "Asist.", uno: "asistencia", varios: "asistencias", si: true, de: (p) => p.asis },
  ga: { nombre: "Gol o asistencia", corto: "Gol o asist.", uno: "gol o asistencia", varios: "goles y asistencias", si: true, de: (p) => p.goles + p.asis },
  tiros: { nombre: "Tiros", corto: "Tiros", uno: "tiro", varios: "tiros", de: (p) => p.tiros },
  puerta: { nombre: "Tiros a puerta", corto: "A puerta", uno: "tiro a puerta", varios: "tiros a puerta", de: (p) => p.puerta },
  faltas: { nombre: "Faltas cometidas", corto: "Faltas", uno: "falta", varios: "faltas", de: (p) => p.faltas },
  recibidas: { nombre: "Faltas recibidas", corto: "Recibidas", uno: "falta recibida", varios: "faltas recibidas", de: (p) => p.recibidas },
  tarjeta: { nombre: "Ve tarjeta", corto: "Tarjeta", uno: "tarjeta", varios: "tarjetas", si: true, de: (p) => p.amarillas + p.rojas },
  paradas: { nombre: "Paradas", corto: "Paradas", uno: "parada", varios: "paradas", portero: true, de: (p) => p.paradas },
};
// Apuestas de partido. campo: número del partido que se compara con la línea.
const EQ = {
  resultado: { nombre: "Ganador" }, doble: { nombre: "Doble oportunidad" },
  goles: { nombre: "Goles", campo: "total", unidad: "goles", rango: [0.5, 6.5] }, ambos: { nombre: "Ambos marcan" },
  handicap: { nombre: "Hándicap", rango: [-4.5, 4.5] },
  corners: { nombre: "Córners", campo: "corners", unidad: "córners", rango: [3.5, 17.5] },
  tarjetas: { nombre: "Tarjetas", campo: "tarjetas", unidad: "tarjetas", rango: [0.5, 11.5] },
};
const PUESTO = { P: "Portero", D: "Defensa", M: "Centrocampista", E: "Mediapunta o extremo", A: "Delantero", "": "" };
const PERIODOS = ["5", "10", "20", "temp", "ant"];
const contar = (lista, f) => {
  let si = 0, total = 0;
  for (const x of lista) { const r = f(x); if (r != null) { total++; if (r) si++; } }
  return { si, total, tasa: total ? si / total : null };
};

export function crearFutbol(ctx) {
  const { esc, n1, n2, pct, pulsado, opcion, deDia, diaCorto, hora, diaLocal, sinTildes, aNumero, almacen, vista, combi, leer, repintar, selector } = ctx;
  const ligas = {};            // datos ya preparados de cada liga
  let L = "primera", D = null; // liga elegida y sus datos
  let dia = null, E = null, ficha = null;
  const F = { tipo: "goles", mercado: "", lado: "", partido: "", sede: "todas", rachaMin: 7, minutos: 60, orden: "racha",
    unaPorJugador: true, sinAusentes: true, texto: "", mercadoEq: "", tope: 40 };

  /* ---------- datos ---------- */
  function preparar(c) {
    const objeto = (fila) => Object.fromEntries(c.columnas.map((k, i) => [k, fila[i]]));
    c.porId = new Map();
    for (const j of c.jugadores) {
      j.actual = j.actual.map(objeto); j.anterior = j.anterior.map(objeto);
      j.busqueda = sinTildes(j.nombre); c.porId.set(j.id, j);
    }
    const stats = (l) => Object.fromEntries(c.columnas_equipo.map((k, i) => [k, l[i]]));
    c.deEquipo = {};
    for (const [t, lista] of Object.entries(c.historial)) {
      const por = (c.deEquipo[t] = {});
      for (const [id, fecha, casa, fuera, gc, gf, a, b, eu] of lista) {
        const sc = stats(a), sf = stats(b);
        (por[casa] ??= []).push(visto({ id, fecha, rival: fuera, casa: 1, gf: gc, gc: gf, propios: sc, ajenos: sf, eu }));
        (por[fuera] ??= []).push(visto({ id, fecha, rival: casa, casa: 0, gf, gc, propios: sf, ajenos: sc, eu }));
      }
    }
    c.dias = [...new Set(c.partidos.map((p) => p.fecha))].sort();
    return c;
  }
  const suma = (a, b) => (a == null || b == null ? null : a + b);
  const visto = (x) => ({ ...x, dif: x.gf - x.gc, total: x.gf + x.gc, corners: suma(x.propios.corners, x.ajenos.corners),
    tarjetas: suma(suma(x.propios.amarillas, x.propios.rojas ?? 0), suma(x.ajenos.amarillas, x.ajenos.rojas ?? 0)) });

  async function cargar(liga, otraVez = false) {
    if (!ligas[liga] || otraVez) {
      const crudo = await leer(`futbol-${liga}`);
      if (!crudo) return null;
      ligas[liga] = preparar(crudo);
    }
    return ligas[liga];
  }
  const cargarTodas = () => Promise.all(Object.keys(LIGAS).map((l) => cargar(l).catch(() => null)));
  async function recargar() {
    await Promise.all(Object.keys(ligas).map((l) => cargar(l, true).catch(() => null))); // la que falle sigue con lo que tenía
    D = ligas[L] ?? null;
  }
  const fechas = () => Object.values(ligas).map((x) => x.actualizado);
  function elegirDia() {
    if (!dia || !D.dias.includes(dia)) dia = (D.partidos.find(pendiente) ?? D.partidos.at(-1))?.fecha;
  }

  const equipo = (id) => D.equipos[id] ?? { corto: "?", nombre: "?", tri: "?" };
  const escudo = (id) => `<img class="logo" src="https://a.espncdn.com/i/teamlogos/soccer/500/${Number(id)}.png" alt="" loading="lazy">`;
  const pendiente = (p) => p.estado !== "final" && p.estado !== "aplazado" && Date.parse(p.utc) > Date.now() - 3 * 3600e3;
  const terminado = (p) => p.estado === "final" && Boolean(p.c);
  const horaDe = (p) => (p.hora_fija ? hora(p.utc) : "Hora por confirmar");
  const cuando = (p) => p.estado === "final" ? (p.prorroga ? "Final (90 min)" : "Final") : p.estado === "aplazado" ? "Aplazado" : !pendiente(p) ? "Resultado pendiente"
    : p.estado === "directo" ? "En juego" : horaDe(p);
  const ladoDe = (p, id) => (p.casa.id === id ? "casa" : "fuera");
  const rivalDe = (p, id) => (p.casa.id === id ? p.fuera.id : p.casa.id);
  const proximo = (id) => D.partidos.find((p) => pendiente(p) && (p.casa.id === id || p.fuera.id === id));
  const deJugador = (j, p) => j.actual.find((x) => x.fecha === p.fecha && (x.rival === p.casa.id || x.rival === p.fuera.id));
  const antesDe = (l, p) => (p && p.estado === "final" ? l.filter((x) => x.fecha < p.fecha) : l);
  const historia = (id, p) => ({ actual: antesDe(D.deEquipo.actual[id] ?? [], p), anterior: D.deEquipo.anterior[id] ?? [] });
  const recorte = (h, k) => k === "temp" ? h.actual : k === "ant" ? h.anterior : [...h.actual, ...h.anterior].slice(0, Number(k));
  const ausente = (p, j) => p.ausentes[ladoDe(p, j.equipo)]?.find((x) => x.id === j.id);
  const nombrePeriodo = (k) => (k === "temp" ? D.temporada : k === "ant" ? D.temporada_anterior : `Últ. ${k}`);
  const conSigno = (h) => (h > 0 ? `+${n1(h)}` : h < 0 ? `−${n1(-h)}` : "0");
  const cuotaJusta = (q) => (q > 0 ? n2(1 / q) : "–");

  // Líneas y cuotas propias: mismo almacén que la NBA, con una "f" delante y la fecha para poder limpiarlas.
  const claveP = (p) => ({ id: `f${p.id}` });
  const mia = (p, quien, m) => (p ? almacen.obtener(claveP(p), { id: quien }, m) : undefined);
  function guardarMia(p, quien, m, cambio) {
    const nuevo = { ...mia(p, quien, m), ...cambio, dia: p.fecha };
    const vacio = nuevo.linea == null && !Object.values(nuevo.cuotas ?? {}).some(Boolean);
    almacen.guardar(claveP(p), { id: quien }, m, vacio ? null : nuevo);
  }

  // Árbitro: [nombre, partidos, tarjetas por partido, factor]. Solo se publica en España.
  const factorArbitro = (p) => p.arbitro?.[3] ?? 1;
  const tipoArbitro = (a) => {
    const r = a[2] / (D.modelo.calor?.media ?? a[2]);
    return a[1] < 6 ? "pocos partidos para juzgarlo" : r >= 1.1 ? "tarjetero" : r <= 0.9 ? "saca pocas" : "en la media";
  };
  const textoArbitro = (a) => a[1] ? `${esc(a[0])}, ${tipoArbitro(a)}: ${n1(a[2])} tarjetas por partido en ${a[1]}` : `${esc(a[0])}, sin partidos suyos guardados`;
  const esperadas = (p) => (p.est.tarjetas[0] + p.est.tarjetas[1]) * factorArbitro(p);
  // Solo se marca si esta temporada el aviso ha servido en esa liga.
  const avisoSirve = () => { const c = D.modelo.calor; return Boolean(c) && c.caliente - c.tranquilo >= 0.5; };
  const calor = (p) => { const c = D.modelo.calor; return !c ? "" : esperadas(p) >= c.desde ? "caliente" : esperadas(p) <= c.hasta ? "tranquilo" : "normal"; };
  // Probabilidad de que un jugador marque, asista o vea tarjeta en un partido.
  function probJugador(p, id, m) {
    const x = p.prob[id];
    if (!x) return null;
    return m === "goles" ? x[0] : m === "asis" ? x[1] : m === "ga" ? 1 - (1 - x[0]) * (1 - x[1]) : m === "tarjeta" ? 1 - (1 - x[2]) ** factorArbitro(p) : null;
  }

  /* ---------- probabilidades ---------- */
  const poisson = (mu) => { const p = [Math.exp(-mu)]; for (let k = 1; k <= 12; k++) p.push(p[k - 1] * mu / k); return p; };
  function marcadores(p) {
    if (p.matriz) return p.matriz;
    const [a, b] = p.est.goles, r = D.empates, pa = poisson(a), pb = poisson(b), celdas = [];
    for (let i = 0; i <= 12; i++) for (let k = 0; k <= 12; k++) {
      const ajuste = i + k === 0 ? 1 - a * b * r : i === 0 && k === 1 ? 1 + a * r : i === 1 && k === 0 ? 1 + b * r : i === 1 && k === 1 ? 1 - r : 1;
      celdas.push({ x: { gf: i, gc: k, dif: i - k, total: i + k }, q: pa[i] * pb[k] * ajuste });
    }
    return (p.matriz = celdas);
  }
  // Córners y tarjetas: binomial negativa, que es una Poisson algo más dispersa.
  function conteos(p, campo) {
    const mu = campo === "tarjetas" ? esperadas(p) : p.est[campo][0] + p.est[campo][1], d = Math.max(D.modelo[`disp_${campo}`], 1.02), r = mu / (d - 1);
    const celdas = [];
    let q = Math.pow(1 / d, r);
    for (let k = 0; k <= 40; k++) { celdas.push({ x: { [campo]: k }, q }); q *= ((r + k) / (k + 1)) * (1 - 1 / d); }
    return celdas;
  }
  // Dice si un partido, visto por uno de los equipos, cumple la apuesta. null: se devuelve.
  // El hándicap siempre se guarda como el del equipo de casa.
  function juicio(m, lado, linea, enCasa = true) {
    const campo = EQ[m].campo;
    if (campo) return (x) => (x[campo] == null || x[campo] === linea ? null : (lado === "mas") === (x[campo] > linea));
    if (m === "ambos") return (x) => (x.gf > 0 && x.gc > 0) === (lado === "mas");
    const dif = (x) => (enCasa ? x.dif : -x.dif);
    if (m === "handicap") return (x) => { const v = dif(x) + linea; return v === 0 ? null : (v > 0) === (lado === "casa"); };
    const vale = { casa: (d) => d > 0, empate: (d) => d === 0, fuera: (d) => d < 0, "1X": (d) => d >= 0, 12: (d) => d !== 0, X2: (d) => d <= 0 }[lado];
    return (x) => vale(dif(x));
  }
  function probabilidad(p, m, lado, linea) {
    const f = juicio(m, lado, linea);
    let si = 0, no = 0;
    for (const { x, q } of m === "corners" || m === "tarjetas" ? conteos(p, m) : marcadores(p)) { const r = f(x); if (r === true) si += q; else if (r === false) no += q; }
    return si / (si + no);
  }
  function estimada(p, m) {
    if (!EQ[m].rango) return null;
    p.lineas ??= {};
    if (p.lineas[m] == null) {
      let mejor = null;
      for (let l = EQ[m].rango[0]; l <= EQ[m].rango[1]; l++) {
        const lejos = Math.abs(probabilidad(p, m, m === "handicap" ? "casa" : "mas", l) - 0.5);
        if (!mejor || lejos < mejor.lejos) mejor = { l, lejos };
      }
      p.lineas[m] = mejor.l;
    }
    return p.lineas[m];
  }
  // La línea de la casa si ya la ha publicado (en córners, la más igualada); si no, la nuestra.
  function suLinea(p, m) {
    if (m !== "corners") return m === "goles" ? p.cuotas?.total?.[0] : null;
    const [x] = Object.entries(p.cuotas?.corners ?? {}).sort(([, a], [, b]) => Math.abs(a[0] - a[1]) - Math.abs(b[0] - b[1]));
    return x && Number(x[0]);
  }
  const lineaDe = (p, m) => mia(p, "eq", m)?.linea ?? suLinea(p, m) ?? estimada(p, m);
  const tresVias = (p) => [["casa", p.casa.id], ["empate", null], ["fuera", p.fuera.id]].map(([l, id]) => ({ l, id, q: probabilidad(p, "resultado", l) }));
  const real = (p) => p.estado !== "final" ? null : visto({ gf: p.casa.goles, gc: p.fuera.goles, propios: p.c ?? {}, ajenos: p.f ?? {} });
  const signoReal = (p) => (p.casa.goles > p.fuera.goles ? "casa" : p.casa.goles < p.fuera.goles ? "fuera" : "empate");
  const pronostico = (p) => tresVias(p).sort((a, b) => b.q - a.q)[0];

  /* ---------- piezas comunes ---------- */
  const tiraLigas = () => `<div class="tira ligas" role="group" aria-label="Liga">${Object.entries(LIGAS).map(([k, n]) => `<button class="pildora" data-f-liga="${k}" data-foco="fl-${k}" ${pulsado(k === L)}>${n}</button>`).join("")}</div>`;
  const tiraDias = () => `<div class="tira" role="group" aria-label="Día">${D.dias.map((d) => {
    const n = D.partidos.filter((p) => p.fecha === d).length;
    return `<button class="pildora" data-f-dia="${d}" data-foco="fd-${d}" ${pulsado(d === dia)}>${esc(deDia(d, { weekday: "short", day: "numeric", month: "short" }))}<small>${n} ${n === 1 ? "partido" : "partidos"}</small></button>`;
  }).join("")}</div>`;
  // En las copas: qué partidos se cuentan y, si no queda ninguno por jugar, que se están viendo los últimos.
  const EU = '<span class="etiqueta">Europa</span>';
  const avisoCopa = () => !D.copa ? "" : `${D.partidos.some(pendiente) ? "" : `<p class="azar">Todavía no hay próximos partidos de ${esc(D.nombre)}. Estos son los últimos que se jugaron.</p>`}
    <p class="gris peque combi-fechas">Contamos los partidos de liga y de Europa. De los equipos de otras ligas, los datos de cada jugador son solo de sus partidos europeos (y en algunos países, también los del equipo).</p>`;
  const finalDe = (p) => `Final: ${p.casa.goles}-${p.fuera.goles}${p.prorroga ? ` a los 90 minutos (${p.prorroga[0]}-${p.prorroga[1]} tras la prórroga${p.prorroga[2] ? ", y penaltis" : ""})` : ""}`;
  const sinPartidos = () => `<p class="vacio">No hay partidos de ${esc(D.nombre)} estos días.</p>`;
  const balance = (l) => `${l.filter((x) => x.dif > 0).length}G ${l.filter((x) => x.dif === 0).length}E ${l.filter((x) => x.dif < 0).length}P`;
  const ruta = (p, m) => `#/futbol/partido/${L}/${p.id}${m ? `/${m}` : ""}`;
  const rutaSim = (p) => `#/futbol/simulador/${L}/${p.id}`;
  const rutaJ = (j, m, lado = "mas", p) => `#/futbol/jugador/${L}/${j.id}/${m}/${lado}${p && terminado(p) ? `/${p.id}` : ""}`;
  const cruce = (p) => `${esc(equipo(p.casa.id).corto)} – ${esc(equipo(p.fuera.id).corto)}`;
  const sello = (bien, texto) => `<span class="sello ${bien ? "bien" : ""}">${bien == null ? "=" : bien ? "✓" : "✕"} ${texto}</span>`;
  const marcas = (lista, clase = "mas") => `<div class="marcas ${clase}" aria-hidden="true">${lista.slice(0, 10).reverse().map((b) => `<i class="${b ? "si" : ""}"></i>`).join("")}</div>`;
  const etiquetaAusente = (p, j) => {
    const a = !terminado(p) && ausente(p, j);
    return a ? `<span class="etiqueta lesion es-baja">${a.sancion ? "Sancionado" : "Ausente"}</span>` : "";
  };

  const motivoAusencia = (a) => a.sancion === "roja" ? "Sancionado por una expulsión" : a.sancion ? `Sancionado por acumular ${a.sancion} amarillas`
    : `Sin ir convocado ${a.faltas === 1 ? "el último partido" : `los últimos ${a.faltas}`}`;

  /* ---------- partidos ---------- */
  function vistaPartidos() {
    const fila = (p, lado) => {
      const id = p[lado].id, h = historia(id, p).actual;
      return `<div class="equipo">${escudo(id)}<span>${esc(equipo(id).nombre)}</span>${p.estado === "final" ? `<span class="marcador num">${p[lado].goles}</span>` : `<span class="num peque">${balance(h)}</span>`}</div>`;
    };
    vista.innerHTML = `<div class="cabecera portada">${selector("futbol")}<h1>Partidos</h1><p class="gris peque">G ganados, E empatados, P perdidos.</p></div>
      ${tiraLigas()}${D.dias.length ? `${tiraDias()}<p class="ir-combi"><a class="boton" href="#/futbol/combinadas">Ver las combinadas</a> <a class="boton" href="#/futbol/simulador">Simulador de partidos</a></p>${avisoCopa()}` : sinPartidos()}
      <div class="partidos">${D.partidos.filter((p) => p.fecha === dia).map((p) => {
        const g = goleadores([p], "goles", {}).slice(0, terminado(p) ? 40 : 1);
        return `<a class="partido" href="${ruta(p)}"><div class="hora"><b>${cuando(p)}</b><span>${p.estado !== "aplazado" && avisoSirve() && calor(p) === "caliente" ? "🔥 Caliente" : ""}</span></div>${fila(p, "casa")}${fila(p, "fuera")}
          ${p.estado === "aplazado" ? "" : `${barra(p)}${terminado(p) ? `<div class="gris peque">${resumenFinal(p, g)}</div>` : g.length ? `<div class="gris peque">Goleador más probable: ${esc(g[0].j.nombre)}, ${pct(g[0].q)}</div>` : ""}`}</a>`;
      }).join("")}</div>`;
  }
  // Reparto entre victoria local, empate y victoria visitante, con sus cifras.
  function barra(p) {
    const t = tresVias(p), ganado = terminado(p) ? signoReal(p) : null;
    return `<div class="tres">${t.map((x) => `<div class="${x.l === ganado ? "cumplida" : ""}"><b class="num">${pct(x.q)}</b><small>${x.id ? esc(equipo(x.id).corto) : "Empate"}${x.l === ganado ? " ✓" : ""}</small></div>`).join("")}</div>`;
  }
  function resumenFinal(p, g) {
    const f = pronostico(p), bien = f.l === signoReal(p), cinco = g.slice(0, 5), si = cinco.filter((x) => x.hizo > 0).length;
    return `${sello(bien, bien ? "Se cumplió lo más probable" : "No se cumplió lo más probable")} ${cinco.length ? `<br>${si} de los 5 goleadores más probables marcaron` : ""}`;
  }

  /* ---------- goleadores y asistentes ---------- */
  function goleadores(partidos, m, { texto = "", sede = "todas", minutos = 0, sinAusentes = true } = {}) {
    const lista = [], t = sinTildes(texto.trim());
    for (const p of partidos) {
      if (p.estado === "aplazado") continue;
      for (const id of Object.keys(p.prob)) {
        const j = D.porId.get(Number(id));
        if (!j || j.puesto === "P" || (t && !j.busqueda.includes(t))) continue;
        const jugado = terminado(p) ? deJugador(j, p) : null;
        const lado = jugado ? (jugado.casa ? "casa" : "fuera") : ladoDe(p, j.equipo);
        if (sede !== "todas" && sede !== lado) continue;
        const previos = antesDe(j.actual, p), ult = previos.slice(0, 8), min = media(ult.map((x) => x.min)) ?? 0;
        if (previos.length + j.anterior.length < 5 || min < minutos || (terminado(p) ? !jugado : sinAusentes && ausente(p, j))) continue;
        lista.push({ p, j, q: probJugador(p, id, m), previos, min, lado, hizo: jugado ? JUG[m].de(jugado) : null });
      }
    }
    return lista.sort((a, b) => b.q - a.q);
  }
  const TEXTOS = { goles: ["de marcar", "marcando", "No marcó", "Goleadores más probables", "Goles"], asis: ["de dar asistencia", "con asistencia", "Sin asistencia", "Asistentes más probables", "Asist."],
    tarjeta: ["de ver tarjeta", "con tarjeta", "Sin tarjeta", "Tarjetas más probables", "Tarj."] };
  function filaGoleador(t, m) {
    const { p, j, previos } = t, de = JUG[m].de, veces = previos.filter((x) => de(x) > 0).length, total = previos.reduce((s, x) => s + de(x), 0);
    return `<a class="tendencia ${t.hizo > 0 ? "cumplida" : ""}" href="${rutaJ(j, m, "mas", p)}"><span class="foto escudo">${escudo(p[t.lado].id)}</span>
      <div><div class="nombre">${esc(j.nombre)} ${etiquetaAusente(p, j)}</div><div>${pct(t.q)} <span class="gris">${TEXTOS[m][0]}</span></div>
        <div class="gris peque">${cruce(p)} · ${cuando(p)}</div>${t.hizo == null ? "" : sello(t.hizo > 0, t.hizo ? `${t.hizo} ${t.hizo === 1 ? JUG[m].uno : JUG[m].varios}` : TEXTOS[m][2])}</div>
      <div class="racha"><div><b>${veces} de ${previos.length}</b> <span class="gris peque">partidos ${TEXTOS[m][1]}</span></div>${marcas(previos.map((x) => de(x) > 0))}</div>
      <div class="tasas num"><div>${total}<small>${JUG[m].varios}</small></div><div>${n1(media(previos.map((x) => x.puerta)))}<small>a puerta/p.</small></div><div>${Math.round(t.min)}<small>min/p.</small></div><div>${cuotaJusta(t.q)}<small>cuota justa</small></div></div></a>`;
  }
  function tablaGoleadores(p, m) {
    const lista = goleadores([p], m), hechos = lista.filter((t) => t.hizo > 0), ver = terminado(p) ? [...new Set([...lista.slice(0, 8), ...hechos])] : lista.slice(0, 10);
    if (!ver.length) return "";
    return `<section class="panel"><h2>${TEXTOS[m][3]}</h2>
      <div class="tabla"><table><thead><tr><th>Si juega</th><th>Prob.</th><th>${TEXTOS[m][4]}</th><th>PJ</th><th title="Tiros a puerta por partido">A puerta</th>${terminado(p) ? "<th>Hizo</th>" : ""}</tr></thead><tbody>
      ${ver.map((t) => `<tr class="${t.hizo > 0 ? "cumplida" : ""}"><td><a href="${rutaJ(t.j, m, "mas", p)}">${esc(t.j.nombre)}</a> <span class="peque">${esc(equipo(p[t.lado].id).tri)}</span></td><td class="clave">${pct(t.q)}</td><td>${t.previos.reduce((s, x) => s + JUG[m].de(x), 0)}</td><td>${t.previos.length}</td><td>${n1(media(t.previos.map((x) => x.puerta)))}</td>${terminado(p) ? `<td>${t.hizo ? `✓ ${t.hizo}` : "0"}</td>` : ""}</tr>`).join("")}
      </tbody></table></div></section>`;
  }

  // Tarjetero: ve tarjeta al menos en uno de cada tres partidos de esta temporada (y lleva tres o más).
  const conTarjeta = (l) => l.filter((x) => JUG.tarjeta.de(x) > 0).length;
  const esTarjetero = (l) => conTarjeta(l) >= 3 && conTarjeta(l) / l.length >= 1 / 3;
  const etiquetaTarjetero = (l) => (esTarjetero(l) ? '<span class="etiqueta tarjetero">Tarjetero</span>' : "");
  // Jugadores con más papeletas de tarjeta. Antes del partido, un hueco para la cuota y el valor que tendría.
  function tablaTarjetas(p, filtros, cuantos) {
    const lista = goleadores([p], "tarjeta", filtros), fin = terminado(p), ver = fin ? [...new Set([...lista.slice(0, cuantos), ...lista.filter((t) => t.hizo > 0)])] : lista.slice(0, cuantos);
    if (!ver.length) return "";
    const cola = (t) => {
      if (fin) return `<td>${t.hizo > 0 ? "✓ Tarjeta" : "No"}</td>`;
      const cuota = mia(p, t.j.id, "tarjeta")?.cuotas?.mas, valor = cuota && t.q * cuota - 1;
      return `<td><input class="cuota-t" inputmode="decimal" placeholder="–" aria-label="Cuota de ${esc(t.j.nombre)}" data-f-cuota-t="${t.j.id}" data-partido="${p.id}" data-foco="fct-${p.id}-${t.j.id}" value="${cuota ? n2(cuota) : ""}"></td>
        <td>${valor ? `<b class="${valor > 0 ? "con-valor" : "gris"}">${valor > 0 ? "+" : "−"}${pct(Math.abs(valor))}</b>` : `<span class="gris">${cuotaJusta(t.q)}</span>`}</td>`;
    };
    return `<div class="tabla"><table class="tarjetas"><thead><tr><th>Si juega</th>${fin ? "<th>Hizo</th>" : '<th>Cuota</th><th title="Sin cuota: la cuota justa">Valor</th>'}</tr></thead><tbody>
      ${ver.map((t) => `<tr class="${t.hizo > 0 ? "cumplida" : ""}"><td><div class="con-amarilla"><span class="amarilla num">${pct(t.q)}</span><div><a href="${rutaJ(t.j, "tarjeta", "mas", p)}">${esc(t.j.nombre)}</a> <span class="peque">${esc(equipo(p[t.lado].id).tri)}</span> ${etiquetaTarjetero(t.previos)}${etiquetaAusente(p, t.j)}<div class="gris peque">${conTarjeta(t.previos)} ${conTarjeta(t.previos) === 1 ? "tarjeta" : "tarjetas"} en ${t.previos.length} · ${n1(media(t.previos.map((x) => x.faltas)))} faltas/p.</div></div></div></td>${cola(t)}</tr>`).join("")}
      </tbody></table></div>`;
  }
  // Pestaña Tarjetas: un bloque por partido, con el árbitro y sus jugadores.
  function bloqueTarjetas(p) {
    const tabla = tablaTarjetas(p, F, 6);
    return !tabla ? "" : `<section class="panel"><h2><a href="${ruta(p, "tarjetas")}">${cruce(p)}</a></h2><p class="gris peque">${cuando(p)} · ${n1(esperadas(p))} tarjetas esperadas${avisoSirve() && calor(p) === "caliente" ? " · 🔥 Caliente" : ""}${terminado(p) ? ` · Hubo ${real(p).tarjetas}` : ""}${p.arbitro ? `<br>Árbitro: ${textoArbitro(p.arbitro)}` : ""}</p>${tabla}</section>`;
  }

  // Lo que se espera de tarjetas en el partido: ambiente, árbitro y quiénes tienen más papeletas.
  function panelTarjetas(p) {
    const c = D.modelo.calor, k = calor(p), a = p.arbitro, r = real(p), h = historia(p.casa.id, p), entre = [...h.actual, ...h.anterior].filter((x) => x.rival === p.fuera.id && x.tarjetas != null);
    const nombre = { caliente: "Partido caliente", tranquilo: "Partido tranquilo", normal: "Partido normal" }[k];
    const de = (id) => { const l = historia(id, p).actual.map((x) => x.propios.amarillas).filter((v) => v != null); return l.length ? `${n1(media(l))} amarillas por partido` : "Sin datos"; };
    return `<section class="panel"><h2>${avisoSirve() && nombre ? `${k === "caliente" ? "🔥 " : ""}${nombre}` : "Tarjetas del partido"}</h2>
      <p><b>${n1(esperadas(p))} tarjetas esperadas</b>${c ? ` <span class="gris">(media de ${D.copa ? "la competición" : "la liga"}: ${n1(c.media)})</span>` : ""}${r?.tarjetas != null ? `<br>Hubo ${r.tarjetas}` : ""}</p>
      <ul class="contexto">${a || L === "primera" || L === "segunda" ? `<li><b>Árbitro</b>${a ? textoArbitro(a) : "Se publica unos días antes del partido"}</li>` : ""}
        <li><b>${esc(equipo(p.casa.id).corto)}</b>${de(p.casa.id)}</li><li><b>${esc(equipo(p.fuera.id).corto)}</b>${de(p.fuera.id)}</li>
        ${entre.length ? `<li><b>Entre ellos</b>${n1(media(entre.map((x) => x.tarjetas)))} tarjetas de media en ${entre.length} ${entre.length === 1 ? "partido" : "partidos"}</li>` : ""}</ul>
      ${c ? `<p class="gris peque">${avisoSirve() ? `Esta temporada, en ${esc(D.nombre)}, los calientes acabaron con ${n1(c.caliente)} tarjetas y los tranquilos con ${n1(c.tranquilo)}.` : `En ${esc(D.nombre)} no marcamos partidos calientes: esta temporada las tarjetas esperadas no han acertado cuáles lo eran.`}</p>` : ""}</section>`;
  }

  /* ---------- un partido ---------- */
  const LADOS = { resultado: ["casa", "empate", "fuera"], doble: ["1X", "12", "X2"], handicap: ["casa", "fuera"] };
  const ladosDe = (m) => LADOS[m] ?? ["mas", "menos"];
  const nombreLado = (p, m, l) => m === "doble" ? l : l === "casa" ? equipo(p.casa.id).corto : l === "fuera" ? equipo(p.fuera.id).corto
    : l === "empate" ? "Empate" : m === "ambos" ? (l === "mas" ? "Sí" : "No") : l === "mas" ? "Más" : "Menos";
  const TEXTO_DOBLE = { "1X": (p) => `${equipo(p.casa.id).corto} gana o empata`, 12: () => "Gana cualquiera de los dos", X2: (p) => `${equipo(p.fuera.id).corto} gana o empata` };

  function abrirPartido(p, m) {
    if (!EQ[m]) m = "resultado";
    if (E?.id !== p.id) E = { id: p.id, periodo: "10", lados: {} };
    E.p = p; E.m = m;
    E.lado = E.lados[m] ?? (m === "resultado" ? pronostico(p).l : m === "doble" ? (pronostico(p).l === "fuera" ? "X2" : "1X") : m === "handicap" ? (p.est.goles[0] >= p.est.goles[1] ? "casa" : "fuera") : "mas");
    E.linea = lineaDe(p, m);
  }
  // Cómo se lee la apuesta elegida desde cada equipo.
  function tituloEquipo(id) {
    const { p, m, lado, linea } = E, enCasa = p.casa.id === id;
    if (EQ[m].campo) return `${lado === "mas" ? "más" : "menos"} de ${n1(linea)} ${EQ[m].unidad}`;
    if (m === "ambos") return lado === "mas" ? "marcan los dos" : "no marcan los dos";
    if (lado === "empate") return "empata";
    if (lado === "12") return "no empata";
    if (m === "handicap") return (lado === "casa") === enCasa ? `con ${conSigno(enCasa ? linea : -linea)}` : `rival con ${conSigno(enCasa ? -linea : linea)}`;
    const suyo = lado === "casa" || lado === "1X" ? enCasa : !enCasa;
    return m === "doble" ? (suyo ? "gana o empata" : "empata o pierde") : suyo ? "gana" : "pierde";
  }
  function panelEquipo(id) {
    const { p, m, lado, linea } = E, enCasa = p.casa.id === id, h = historia(id, p), f = juicio(m, lado, linea, enCasa), l = recorte(h, E.periodo);
    const items = [], cuenta = (x) => { const a = contar(x, f); return `${a.si} de ${a.total} (${pct(a.tasa)})`; };
    const seg = (cond) => seguidos(h.actual.map(cond)).actual;
    const [g, pi, inv, sin] = [seg((x) => x.dif > 0), seg((x) => x.dif < 0), seg((x) => x.dif >= 0), seg((x) => x.dif <= 0)];
    if (h.actual.length) items.push(["Racha", `${g > 1 ? `${g} victorias seguidas` : pi > 1 ? `${pi} derrotas seguidas` : inv > 1 ? `${inv} partidos sin perder` : sin > 1 ? `${sin} partidos sin ganar` : g ? "Viene de ganar" : "Viene de perder"} · ${balance(h.actual)}`]);
    const sede = h.actual.filter((x) => Boolean(x.casa) === enCasa);
    if (sede.length) items.push([enCasa ? "En casa" : "Fuera de casa", `${balance(sede)} · se cumple en ${cuenta(sede)}`]);
    if (h.actual.length) {
      items.push(["Goles", `Marca en ${h.actual.filter((x) => x.gf > 0).length} de ${h.actual.length}; portería a cero en ${h.actual.filter((x) => x.gc === 0).length}`]);
      const derrotas = h.actual.filter((x) => x.dif < 0);
      if (m === "handicap" && derrotas.length) items.push(["Cuando pierde", `Por ${n1(media(derrotas.map((x) => -x.dif)))} de media; por 2 o más en ${derrotas.filter((x) => x.dif < -1).length} de ${h.actual.length} partidos`]);
    }
    const prom = (k) => [n1(media(l.map((x) => x.propios[k]).filter((v) => v != null))), n1(media(l.map((x) => x.ajenos[k]).filter((v) => v != null)))];
    const dos = m === "corners" ? ["Córners", ...prom("corners")] : m === "tarjetas" ? ["Amarillas", ...prom("amarillas")] : ["Tiros a puerta", ...prom("puerta")];
    return `<section class="panel"><h2 class="con-escudo">${escudo(id)} ${esc(equipo(id).corto)}: ${tituloEquipo(id)}</h2>
      <div class="periodos" role="group" aria-label="Periodo">${PERIODOS.map((k) => { const a = contar(recorte(h, k), f); return `<button data-f-periodo="${k}" data-foco="fp-${id}-${k}" ${pulsado(k === E.periodo)}><small>${nombrePeriodo(k)}</small><b>${pct(a.tasa)}</b><small class="num">${a.si}/${a.total}</small></button>`; }).join("")}</div>
      <div class="resumen"><span>Marca <b>${n1(media(l.map((x) => x.gf)))}</b></span><span>Recibe <b>${n1(media(l.map((x) => x.gc)))}</b></span><span>${dos[0]} <b>${dos[1]}</b>, rival <b>${dos[2]}</b></span></div>
      <div class="grafico" data-f-grafico="${id}"></div><div class="leyenda"><span class="lado">Se cumple</span><span class="lado menos">No se cumple</span></div>
      <ul class="contexto">${items.map(([t, v]) => `<li><b>${t}</b>${v}</li>`).join("")}<li><b>${terminado(p) ? "Habituales que no estuvieron" : "Sancionados y ausencias de habituales"}</b>${listaAusentes(p, id)}</li></ul></section>`;
  }
  function listaAusentes(p, id) {
    const l = p.ausentes[ladoDe(p, id)].filter((a) => a.h || a.sancion).map((a) => ({ ...a, j: D.porId.get(a.id) })).filter((a) => a.j);
    if (!l.length) return terminado(p) ? "Ninguno" : "Ninguna que sepamos";
    return `<div class="bajas">${l.map(({ j, ...a }) => { const x = antesDe(j.actual, p); return `<div><a href="${rutaJ(j, j.puesto === "P" ? "paradas" : "goles")}"><u>${esc(j.nombre)}</u></a><br><span class="gris peque">${terminado(p) ? "" : `${motivoAusencia(a)} · `}${x.length} partidos, ${x.reduce((s, y) => s + y.goles, 0)} goles</span></div>`; }).join("")}</div>`;
  }
  function panelLinea() {
    const { p, m, lado, linea } = E, propia = mia(p, "eq", m), cuota = propia?.cuotas?.[lado], q = probabilidad(p, m, lado, linea), r = real(p);
    const casa = apuestas(p).find((a) => a.m === m && a.lado === lado && a.linea === linea);
    const valorLinea = m === "handicap" ? conSigno(lado === "casa" ? linea : -linea) : n1(linea), [ga, gb] = p.est.goles;
    const nota = m === "corners" || m === "tarjetas" ? m === "tarjetas" ? `Esperadas: ${n1(esperadas(p))} tarjetas. ${p.arbitro ? `Árbitro: ${textoArbitro(p.arbitro)}.` : ""}` : `Esperados: ${n1(p.est[m][0] + p.est[m][1])} córners.` : `Goles esperados: ${esc(equipo(p.casa.id).corto)} ${n1(ga)}, ${esc(equipo(p.fuera.id).corto)} ${n1(gb)}.`;
    const bien = r && juicio(m, lado, linea)(r);
    return `<section class="panel linea-panel">${r ? `<p>${sello(bien, `${bien == null ? "Se devuelve" : bien ? "Cumplida" : "Fallada"}: ${EQ[m].campo && r[EQ[m].campo] != null ? `${r[EQ[m].campo]} ${EQ[m].unidad}` : `${r.gf}-${r.gc}`}`)}</p>` : ""}
      <div class="segmento" role="group" aria-label="Lado">${ladosDe(m).map((l) => `<button data-f-lado="${l}" data-foco="fs-${l}" ${pulsado(l === lado)}>${esc(nombreLado(p, m, l))}</button>`).join("")}</div>
      ${m === "doble" ? `<p>${esc(TEXTO_DOBLE[lado](p))}</p>` : ""}
      ${EQ[m].rango ? `<div class="campo">${m === "handicap" ? `Hándicap de ${esc(nombreLado(p, m, lado))}` : "Línea"}<div class="paso"><button data-f-paso="-1" data-foco="f-" aria-label="Bajar la línea">−</button><input id="f-linea" data-foco="f-linea" aria-label="Línea" value="${valorLinea}"><button data-f-paso="1" data-foco="f+" aria-label="Subir la línea">+</button></div></div>
        ${propia?.linea != null ? `<button class="enlace" data-f-estimada>Volver a la línea ${suLinea(p, m) == null ? "estimada" : "de la casa"}</button>` : `<p class="gris peque">${suLinea(p, m) == null ? "Línea estimada por nosotros" : "Línea de DraftKings"}. Cámbiala por la de tu casa.</p>`}` : ""}
      <label class="campo">Cuota<input id="f-cuota" data-foco="f-cuota" inputmode="decimal" placeholder="Ej.: 1,90" value="${cuota ? n2(cuota) : ""}"></label>
      <p class="veredicto"><b>Estimación: ${pct(q)}</b> <span class="gris">(cuota justa ${cuotaJusta(q)})</span>${casa ? `<br><b>La casa: ${pct(casa.q)}</b> <span class="gris">(paga ${n2(casa.cuota)}${casa.deducida ? " aprox." : ""})</span>${Math.abs(q - casa.q) >= 0.05 ? `<br>${NO_COINCIDEN}` : ""}` : ""}${cuota ? `<br>Con esa cuota necesitas acertar el ${n1(necesario(cuota) * 100)} %` : ""}<br><span class="gris peque">${nota} ${r ? "Hecha con los datos de antes del partido." : "No descuenta las ausencias."}</span></p></section>`;
  }
  function duelos() {
    const { p, m, lado, linea } = E, h = historia(p.casa.id, p), f = juicio(m, lado, linea), l = [...h.actual, ...h.anterior].filter((x) => x.rival === p.fuera.id);
    if (!l.length) return `<section class="panel"><h2>Enfrentamientos entre ellos</h2><p class="gris">Ninguno${D.copa ? "" : " en esta liga"} en las dos últimas temporadas.</p></section>`;
    return `<section class="panel"><h2>Enfrentamientos entre ellos</h2><div class="tabla"><table><thead><tr><th>Fecha</th><th>Resultado</th><th title="Córners">Córn.</th><th title="Tarjetas">Tarj.</th></tr></thead><tbody>${l.map((x) => {
      const [a, b] = x.casa ? [p.casa.id, p.fuera.id] : [p.fuera.id, p.casa.id], ok = f(x);
      return `<tr><td>${esc(deDia(x.fecha, { day: "numeric", month: "numeric", year: "2-digit" }))}</td><td class="clave"><span class="${ok == null ? "" : `lado ${ok ? "" : "menos"}`}">${esc(equipo(a).tri)} ${x.casa ? `${x.gf}-${x.gc}` : `${x.gc}-${x.gf}`} ${esc(equipo(b).tri)}</span></td><td>${x.corners ?? "–"}</td><td>${x.tarjetas ?? "–"}</td></tr>`;
    }).join("")}</tbody></table></div></section>`;
  }
  function graficos() {
    for (const caja of document.querySelectorAll("[data-f-grafico]")) {
      const id = Number(caja.dataset.fGrafico), { p, m, lado, linea } = E, enCasa = p.casa.id === id, f = juicio(m, lado, linea, enCasa), campo = EQ[m].campo;
      const l = recorte(historia(id, p), E.periodo).filter((x) => !campo || x[campo] != null).reverse();
      if (!l.length) { caja.innerHTML = '<p class="vacio">Sin partidos.</p>'; continue; }
      const ref = m === "handicap" ? (enCasa ? -linea : linea) : campo ? linea : 0;
      dibujarBarras(caja, l.map((x) => ({ v: campo ? x[campo] : x.dif, ok: f(x), cifra: campo && campo !== "total" ? x[campo] : `${x.gf}-${x.gc}`, rival: esc(equipo(x.rival).tri), fecha: diaCorto(x.fecha),
        titulo: esc(`${diaCorto(x.fecha)}, ${equipo(x.rival).corto}: ${x.gf}-${x.gc}`),
        globo: `<b>${x.dif > 0 ? "Ganó" : x.dif < 0 ? "Perdió" : "Empató"} ${x.gf}-${x.gc}</b><br>${esc(deDia(x.fecha, { day: "numeric", month: "short", year: "numeric" }))} · ${x.casa ? "vs" : "en"} ${esc(equipo(x.rival).corto)}${x.eu ? " (Europa)" : ""}<br>${x.corners ?? "–"} córners · ${x.tarjetas ?? "–"} tarjetas` })),
        ref, { alto: 220, signo: !campo, textoLinea: campo ? n1(linea) : "" });
    }
  }
  function vistaPartido(id, m) {
    const p = D.partidos.find((x) => x.id === id);
    if (!p) return false;
    abrirPartido(p, m);
    const rachas = p.estado === "aplazado" ? { lista: [], juzgadas: { total: 0 } } : rachasEquipos([p], { ...F, mercadoEq: "", sede: "todas", rachaMin: 7, orden: "cumplidas" });
    const deJug = p.estado === "aplazado" ? { lista: [], juzgadas: { total: 0 } } : rachasJugadores([p], { ...F, mercado: "", lado: "", sede: "todas", texto: "", rachaMin: 7, minutos: 60, orden: "cumplidas", unaPorJugador: true, sinAusentes: true });
    const bloque = (r, fila, titulo) => r.lista.length ? `<section class="bloque"><h2>${r.juzgadas.total ? `${titulo}: se cumplieron ${r.juzgadas.si} de ${r.juzgadas.total}` : titulo}</h2><div class="lista">${r.lista.slice(0, 12).map(fila).join("")}</div></section>` : "";
    vista.innerHTML = `<button class="volver" data-volver="#/futbol/partidos">‹ Volver</button>
      <div class="cabecera portada"><h1>${cruce(p)}</h1><p class="gris">${FASES[p.fase] ? `${esc(D.nombre)}, ${FASES[p.fase].toLowerCase()} · ` : ""}${p.estado === "final" ? finalDe(p) : p.estado === "previo" && pendiente(p) ? `${esc(diaLocal(p.utc))}, ${horaDe(p)}` : cuando(p)}${p.campo ? ` · ${esc(p.campo)}` : ""}</p></div>
      ${p.estado === "aplazado" ? "" : `<div class="grande">${barra(p)}</div>${sinEmpezar(p) ? `<p class="ir-combi"><a class="boton simular" href="${rutaSim(p)}">Simular este partido</a></p>` : ""}${bloqueCombinada(p)}
      <div class="duo bloque">${tablaGoleadores(p, "goles")}${tablaGoleadores(p, "asis")}${tablaParejas(p)}${((t) => t && `<section class="panel"><h2>Tarjetas más probables</h2>${t}</section>`)(tablaTarjetas(p, {}, 8))}${panelTarjetas(p)}</div>`}
      <section class="bloque" id="analisis"><h2>Análisis de los equipos</h2>
        <div class="tira" role="group" aria-label="Apuesta">${Object.entries(EQ).map(([k, x]) => `<button class="pildora" data-f-mercado="${k}" data-foco="fm-${k}" ${pulsado(k === E.m)}>${x.nombre}</button>`).join("")}</div>
        <div class="ficha"><div>${panelEquipo(p.casa.id)}${panelEquipo(p.fuera.id)}</div><div class="lado-derecho">${panelLinea()}${duelos()}${notaModelo()}</div></div></section>
      ${bloque(rachas, filaEquipo, "Rachas de los equipos")}${bloque(deJug, filaJugador, "Rachas de jugadores")}`;
    graficos();
    return true;
  }
  function notaModelo() {
    const x = D.modelo;
    return x.n < 40 ? "" : `<p class="gris peque">Esta temporada, en ${esc(D.nombre)}, lo más probable se cumplió en ${x.acierto} de ${x.n} partidos (${pct(x.acierto / x.n)}). Ir siempre con el de casa: ${pct(x.casa / x.n)}.</p>`;
  }

  /* ---------- rachas ---------- */
  function ordenar(lista, orden) {
    const fuerza = (a, b) => a.rareza - b.rareza || b.l10.tasa - a.l10.tasa;
    return lista.sort(orden === "hora" ? (a, b) => a.p.utc.localeCompare(b.p.utc) || fuerza(a, b)
      : orden === "cumplidas" ? (a, b) => (b.cumplida === true) - (a.cumplida === true) || fuerza(a, b) : fuerza);
  }
  const juzgar = (lista) => { const l = lista.filter((t) => t.cumplida != null); return { si: l.filter((t) => t.cumplida).length, total: l.length, esperadas: l.reduce((s, t) => s + t.temp.tasa, 0) }; };

  function rachasEquipos(partidos, f) {
    const lista = [];
    let revisadas = 0, azar = 0;
    for (const p of partidos) {
      if (p.estado === "aplazado") continue;
      const r = real(p), publicadas = apuestas(p).filter((a) => !a.deducida), g = lineaDe(p, "goles"), co = lineaDe(p, "corners"), ta = lineaDe(p, "tarjetas");
      for (const lado of ["casa", "fuera"]) {
        if (f.sede !== "todas" && f.sede !== lado) continue;
        const id = p[lado].id, enCasa = lado === "casa", otro = enCasa ? "fuera" : "casa", h = historia(id, p);
        if (h.actual.length < 8) continue;
        const opciones = [["resultado", lado, null, "Gana"], ["resultado", otro, null, "Pierde", "menos"], ["resultado", "empate", null, "Empata"],
          ["doble", enCasa ? "1X" : "X2", null, "Gana o empata"], ["doble", enCasa ? "X2" : "1X", null, "Empata o pierde", "menos"],
          ["ambos", "mas", null, "Marcan los dos"], ["ambos", "menos", null, "No marcan los dos", "menos"],
          ...[["goles", g], ["corners", co], ["tarjetas", ta]].flatMap(([m, x]) => [[m, "mas", x, `Más de ${n1(x)} ${EQ[m].unidad}`], [m, "menos", x, `Menos de ${n1(x)} ${EQ[m].unidad}`, "menos"]]),
          ["handicap", lado, enCasa ? 1.5 : -1.5, "Hándicap +1,5"]];
        for (const [m, l, linea, texto, clase = "mas"] of opciones) {
          if (f.mercadoEq && f.mercadoEq !== m) continue;
          const cumple = juicio(m, l, linea, enCasa), l10 = contar(h.actual.slice(0, 10), cumple), temp = contar(h.actual, cumple);
          if (!l10.total) continue;
          revisadas++;
          const minimo = Math.ceil((f.rachaMin / 10) * l10.total - 1e-9);
          if (!r) azar += probabilidadAzar(temp.total, temp.si, l10.total, minimo);
          if (l10.si < minimo) continue;
          lista.push({ p, id, m, texto, clase, cuota: publicadas.find((a) => a.m === m && a.lado === l && a.linea === linea)?.cuota, l10, temp, l5: contar(h.actual.slice(0, 5), cumple), ant: contar(h.anterior, cumple), hechos: h.actual.map(cumple),
            est: probabilidad(p, m, l, linea), cumplida: r ? juicio(m, l, linea)(r) : null, hizo: r && (EQ[m].campo && r[EQ[m].campo] != null ? `${r[EQ[m].campo]} ${EQ[m].unidad}` : `${r.gf}-${r.gc}`),
            rareza: probabilidadAzar(temp.total, temp.si, l10.total, l10.si) });
        }
      }
    }
    return { lista: ordenar(lista, f.orden), revisadas, azar, total: lista.filter((t) => t.cumplida == null).length, juzgadas: juzgar(lista) };
  }
  const filaRacha = (t, enlace, id, nombre, apuesta, detalle, ultima) => {
    const racha = seguidos(t.hechos.map((x) => x !== false)).actual, tasa = (n, a) => `<div>${pct(a)}<small>${n}</small></div>`;
    return `<a class="tendencia ${t.cumplida ? "cumplida" : ""}" href="${enlace}"><span class="foto escudo">${escudo(id)}</span>
      <div><div class="nombre">${nombre}</div><div><span class="lado ${t.clase}">${apuesta}</span>${t.cuota ? ` <b class="cuota num">${n2(t.cuota)}</b>` : ""}</div><div class="gris peque">${detalle}</div>${t.cumplida == null ? "" : sello(t.cumplida, `${t.cumplida ? "Cumplida" : "Fallada"}: ${t.hizo}`)}</div>
      <div class="racha"><div><b>${t.l10.si} de ${t.l10.total}</b> <span class="gris peque">${t.cumplida == null ? "últimos partidos" : "partidos anteriores"}</span></div>${marcas(t.hechos, t.clase)}<div class="gris peque">${racha >= 3 ? `${racha} seguidos` : ""}</div></div>
      <div class="tasas num">${tasa("Últ. 5", t.l5.tasa)}${tasa(D.temporada, t.temp.tasa)}${tasa(D.temporada_anterior, t.ant.tasa)}${ultima}</div></a>`;
  };
  const filaEquipo = (t) => filaRacha(t, ruta(t.p, t.m), t.id, esc(equipo(t.id).corto), t.texto, `${ladoDe(t.p, t.id) === "casa" ? "vs" : "en"} ${esc(equipo(rivalDe(t.p, t.id)).corto)} · ${cuando(t.p)}`, `<div>${pct(t.est)}<small>Estim.</small></div>`);

  const lineaJ = (m, valores) => (JUG[m].si ? 0.5 : lineaEstimada(valores) ?? 0.5);
  const apuestaJ = (m, lado, linea) => JUG[m].si ? `${JUG[m].nombre}${lado === "menos" ? ": no" : ""}` : `${lado === "mas" ? "Más" : "Menos"} de ${n1(linea)} ${JUG[m].varios}`;
  function rachasJugadores(partidos, f) {
    const texto = sinTildes(f.texto.trim());
    let lista = [], revisadas = 0, azar = 0;
    for (const p of partidos) {
      if (p.estado === "aplazado") continue;
      for (const id of Object.keys(p.prob)) {
        const j = D.porId.get(Number(id)), jugado = j && terminado(p) ? deJugador(j, p) : null;
        if (!j || (texto && !j.busqueda.includes(texto)) || (terminado(p) ? !jugado : f.sinAusentes && ausente(p, j))) continue;
        const lado = jugado ? (jugado.casa ? "casa" : "fuera") : ladoDe(p, j.equipo), previos = antesDe(j.actual, p);
        if ((f.sede !== "todas" && f.sede !== lado) || previos.length < 8 || media(previos.map((x) => x.min)) < f.minutos) continue;
        for (const m of f.mercado ? [f.mercado] : Object.keys(JUG)) {
          if (Boolean(JUG[m].portero) !== (j.puesto === "P")) continue;
          const valores = previos.map(JUG[m].de), linea = mia(p, j.id, m)?.linea ?? lineaJ(m, valores), temp = aciertos(valores, linea, "mas");
          if (JUG[m].si ? temp.tasa < 0.2 : temp.tasa < 0.3 || temp.tasa > 0.7) continue; // muy descompensada: no es una racha
          for (const l of JUG[m].si ? ["mas"] : ["mas", "menos"]) {
            if (f.lado && f.lado !== l) continue;
            revisadas++;
            const l10 = aciertos(valores.slice(0, 10), linea, l), t = aciertos(valores, linea, l), minimo = Math.ceil((f.rachaMin / 10) * l10.total - 1e-9);
            if (!jugado && l10.total) azar += probabilidadAzar(t.total, t.si, l10.total, minimo);
            if (!l10.total || l10.si < minimo) continue;
            const hizo = jugado && JUG[m].de(jugado);
            lista.push({ p, j, m, lado: l, linea, clase: l, l10, temp: t, l5: aciertos(valores.slice(0, 5), linea, l), ant: aciertos(j.anterior.map(JUG[m].de), linea, l),
              hechos: valores.map((v) => (v === linea ? null : (l === "mas") === (v > linea))), equipo: p[lado].id, media: media(valores),
              cumplida: hizo == null || hizo === linea ? null : (l === "mas") === (hizo > linea), hizo: hizo == null ? "" : `${hizo} ${hizo === 1 ? JUG[m].uno : JUG[m].varios}`,
              rareza: probabilidadAzar(t.total, t.si, l10.total, l10.si) });
          }
        }
      }
    }
    const total = lista.filter((t) => t.cumplida == null).length, juzgadas = juzgar(lista);
    lista = ordenar(lista, "racha");
    if (f.unaPorJugador) { const vistos = new Set(); lista = lista.filter((t) => !vistos.has(t.j.id) && vistos.add(t.j.id)); }
    return { lista: ordenar(lista, f.orden), revisadas, azar, total, juzgadas };
  }
  const filaJugador = (t) => filaRacha(t, rutaJ(t.j, t.m, t.lado, t.p), t.equipo, `${esc(t.j.nombre)} ${etiquetaAusente(t.p, t.j)}`, apuestaJ(t.m, t.lado, t.linea), `${cruce(t.p)} · ${cuando(t.p)}`, `<div>${n1(t.media)}<small>Media</small></div>`);

  const TIPOS = [["goles", "Goles"], ["asis", "Asist."], ["parejas", "Parejas"], ["tarjeta", "Tarjetas"], ["jugadores", "Jugadores"], ["equipos", "Equipos"]];
  function vistaTendencias() {
    const partidos = D.partidos.filter((p) => p.fecha === dia), rank = F.tipo in TEXTOS || F.tipo === "parejas", eq = F.tipo === "equipos";
    if (F.partido && !partidos.some((p) => p.id === F.partido)) F.partido = "";
    if (!D.dias.length) { vista.innerHTML = `<div class="cabecera portada">${selector("futbol")}<h1>Tendencias</h1></div>${tiraLigas()}${sinPartidos()}`; return; }
    const seg = (campo, opciones, n) => `<div class="segmento" role="group" aria-label="${n}">${opciones.map(([v, t]) => `<button type="button" data-f-filtro="${campo}" data-valor="${v}" ${pulsado(F[campo] === v)}>${t}</button>`).join("")}</div>`;
    const casilla = (campo, t) => `<label class="casilla"><input type="checkbox" data-f-filtro="${campo}"${F[campo] ? " checked" : ""}> ${t}</label>`;
    vista.innerHTML = `<div class="cabecera portada">${selector("futbol")}<h1>Tendencias</h1>${eq ? '<p class="gris peque">Con cuota, la línea es la de DraftKings, muy parecida a Bet365. Sin cuota, es una estimación nuestra.</p>' : ""}</div>${tiraLigas()}
      <div class="segmento tipo-f seis" role="group" aria-label="Tipo">${TIPOS.map(([k, t]) => `<button data-f-tipo="${k}" data-foco="ft-${k}" ${pulsado(k === F.tipo)}>${t}</button>`).join("")}</div>${tiraDias()}${avisoCopa()}
      <div class="con-lateral"><details class="filtros"${matchMedia("(min-width: 861px)").matches || F.abierto ? " open" : ""}><summary>Filtros</summary><div class="grupo">
        ${eq ? `<label class="campo">Apuesta<select data-f-filtro="mercadoEq">${opcion("", "Todas", F.mercadoEq)}${Object.entries(EQ).map(([k, x]) => opcion(k, x.nombre, F.mercadoEq)).join("")}</select></label>` : `<label class="campo">Jugador<input type="search" data-f-filtro="texto" value="${esc(F.texto)}" placeholder="Nombre"></label>`}
        ${F.tipo === "jugadores" ? `<label class="campo">Estadística<select data-f-filtro="mercado">${opcion("", "Todas", F.mercado)}${Object.entries(JUG).map(([k, x]) => opcion(k, x.nombre, F.mercado)).join("")}</select></label><div class="campo">Lado${seg("lado", [["", "Ambos"], ["mas", "Más"], ["menos", "Menos"]], "Lado")}</div>` : ""}
        <label class="campo">Partido<select data-f-filtro="partido">${opcion("", "Todos", F.partido)}${partidos.map((p) => opcion(p.id, `${equipo(p.casa.id).corto} – ${equipo(p.fuera.id).corto}`, F.partido)).join("")}</select></label>
        <div class="campo">Juega${seg("sede", [["todas", "Todos"], ["casa", "En casa"], ["fuera", "Fuera"]], "Sede")}</div>
        ${rank ? "" : `<label class="campo"><span class="peque gris">Racha mínima: <output>${F.rachaMin} de 10</output></span><input type="range" min="6" max="10" value="${F.rachaMin}" data-f-filtro="rachaMin"></label>
        <label class="campo">Ordenar por<select data-f-filtro="orden">${opcion("racha", "Racha más llamativa", F.orden)}${opcion("hora", "Hora del partido", F.orden)}${opcion("cumplidas", "Cumplidas primero", F.orden)}</select></label>`}
        ${eq ? "" : `<label class="campo"><span class="peque gris">Minutos por partido: <output>${F.minutos} o más</output></span><input type="range" min="0" max="90" step="10" value="${F.minutos}" data-f-filtro="minutos"></label><div>${F.tipo === "jugadores" ? casilla("unaPorJugador", "Una por jugador") : ""}${casilla("sinAusentes", "Ocultar ausentes y sancionados")}</div>`}
      </div></details><div id="f-lista"></div></div>`;
    pintarLista();
  }
  function pintarLista() {
    const caja = document.querySelector("#f-lista"), partidos = D.partidos.filter((p) => p.fecha === dia && (!F.partido || p.id === F.partido)), unico = F.partido && partidos[0];
    const entero = (x) => Math.round(x).toLocaleString("es-ES");
    let lista, fila, cabeza = "", cuerpo = "";
    if (F.tipo in TEXTOS) {
      lista = goleadores(partidos, F.tipo, F); fila = (t) => filaGoleador(t, F.tipo);
      const j = lista.filter((t) => t.hizo != null).slice(0, 20), si = j.filter((t) => t.hizo > 0).length;
      cabeza = j.length ? `<p class="azar"><b>${{ goles: "Marcaron", asis: "Dieron asistencia", tarjeta: "Vieron tarjeta" }[F.tipo]} ${si} de los ${j.length} más probables.</b> Lo esperable era ${entero(j.reduce((s, t) => s + t.q, 0))}.</p>`
        : `<p class="azar">Probabilidad si juega, según sus ${{ goles: "goles, tiros a puerta, minutos y rival", asis: "asistencias, minutos y rival", tarjeta: "tarjetas, faltas, minutos y partido" }[F.tipo]}. Si tu casa paga <b>más que la cuota justa</b>, la apuesta sería buena… siempre que la estimación acierte.</p>`;
      if (F.tipo === "tarjeta") {
        cuerpo = partidos.filter((p) => p.estado !== "aplazado").map(bloqueTarjetas).join("");
        if (!j.length) cabeza = '<p class="azar">Escribe la cuota de tu casa y verás el <b>valor</b>: lo que ganarías de media si la estimación fuera exacta. Sin cuota, sale la cuota justa.</p>';
      }
    } else if (F.tipo === "parejas") {
      lista = D.goles?.length ? parejas(partidos, F).filter((t) => t.q >= 0.02) : []; fila = filaPareja;
      const j = lista.filter((t) => t.hizo != null).slice(0, 20), si = j.filter((t) => t.hizo).length;
      cabeza = j.length ? `<p class="azar"><b>Se cumplieron ${si} de las ${j.length} parejas más probables.</b> Lo esperable era ${n1(j.reduce((s, t) => s + t.q, 0))}.</p>`
        : '<p class="azar">Que uno dé una asistencia y el otro marque. Sale poco, pero paga mucho: solo compensa si tu casa da <b>más que la cuota justa</b>.' + avisoGoles() + '</p>';
    } else {
      const r = F.tipo === "equipos" ? rachasEquipos(partidos, F) : rachasJugadores(partidos, F), c = r.juzgadas;
      lista = r.lista; fila = F.tipo === "equipos" ? filaEquipo : filaJugador;
      cabeza = (c.total ? `<p class="azar"><b>Se cumplieron ${c.si} de ${c.total}</b> (${pct(c.si / c.total)}). Por su media de la temporada, lo esperable era ${entero(c.esperadas)}.</p>` : "") +
        (r.azar ? `<p class="azar"><b>${entero(r.total)} ${r.total === 1 ? "racha" : "rachas"}</b> de ${F.rachaMin}/10 o más. Por puro azar saldrían unas <b>${entero(r.azar)}</b>, así que una racha sola dice poco.</p>` : "");
    }
    caja.innerHTML = (unico ? `<div class="solo-partido"><span>Solo <b>${cruce(unico)}</b></span><button class="enlace" data-f-todos>Ver todos los partidos</button></div>` : "") + cabeza +
      (cuerpo ? `<div class="bloques">${cuerpo}</div>` : lista.length ? `<div class="lista">${lista.slice(0, F.tope).map(fila).join("")}</div>` : '<p class="vacio">Nada cumple estos filtros. Prueba a bajar los mínimos.</p>') +
      (!cuerpo && lista.length > F.tope ? `<button class="boton mas-filas" data-f-mas>Ver más (${lista.length - F.tope})</button>` : "");
  }

  /* ---------- combinadas ---------- */
  let diaC = null, intentadas = false;
  const enLiga = (l, f) => { const antes = [L, D]; [L, D] = [l, ligas[l]]; try { return f(); } finally { [L, D] = antes; } };
  // La jornada de un día: de viernes a lunes, o de martes a jueves.
  function jornada(d) {
    const f = new Date(`${d}T12:00:00Z`), s = f.getUTCDay(), finde = [5, 6, 0, 1].includes(s), desde = finde ? (s + 2) % 7 : s - 2;
    return Array.from({ length: finde ? 4 : 3 }, (_, i) => new Date(f.getTime() + (i - desde) * 864e5).toISOString().slice(0, 10));
  }
  const ladoCasa = (p, lado) => (lado === "empate" ? null : p[lado].id);
  const pieDe = (p) => `${LIGAS[L]} · ${combi.A.verF !== "partido" && combi.A.cuando !== "dia" ? `${esc(deDia(p.fecha, { weekday: "short", day: "numeric" }))}, ` : ""}${cuando(p)}`;

  // Todas las apuestas de un partido con cuota real: {m, lado, linea, cuota, q}. q es la probabilidad según la casa, sin su margen.
  // Las líneas de goles que la casa no da se deducen de la principal; la doble oportunidad, de las cuotas del 1X2.
  function apuestas(p) {
    const c = p.cuotas, l = [];
    if (!c || p.estado === "aplazado") return l;
    const pon = (m, lado, linea, cuota, q, deducida) => l.push({ m, lado, linea, cuota, q, deducida }); // deducida: calculada con otra cuota de la casa
    const { casa, empate, fuera } = c.gana, dos = (m, linea, [mas, menos], deducida) => {
      const q = 1 / mas / (1 / mas + 1 / menos);
      pon(m, "mas", linea, mas, q, deducida); pon(m, "menos", linea, menos, 1 - q, deducida);
      return q;
    };
    if (casa && empate && fuera) {
      const s = 1 / casa + 1 / empate + 1 / fuera, junta = (a, b) => 1 / (1 / a + 1 / b);
      for (const [lado, o] of [["casa", casa], ["empate", empate], ["fuera", fuera]]) pon("resultado", lado, null, o, 1 / o / s);
      for (const [lado, o] of [["1X", junta(casa, empate)], ["X2", junta(empate, fuera)]]) pon("doble", lado, null, o, 1 / o / s, true);
    }
    const [linea, mas, menos] = c.total ?? [];
    if (linea && mas && menos) {
      const q = 1 / mas / (1 / mas + 1 / menos), margen = 1 / mas + 1 / menos;
      const pasa = (mu, x) => { let si = 0, no = 0; poisson(mu).forEach((v, k) => { if (k > x) si += v; else if (k < x) no += v; }); return si / (si + no); };
      let a = 0.3, b = 7;
      for (let i = 0; i < 40; i++) { const mu = (a + b) / 2; if (pasa(mu, linea) < q) a = mu; else b = mu; }
      for (const x of [1.5, 2.5, 3.5, 4.5]) x === linea ? dos("goles", x, [mas, menos]) : dos("goles", x, [1 / (pasa(a, x) * margen), 1 / ((1 - pasa(a, x)) * margen)], true);
    }
    if (c.ambos) dos("ambos", null, c.ambos);
    for (const [x, par] of Object.entries(c.corners ?? {})) dos("corners", Number(x), par);
    return l;
  }
  const textoApuesta = (p, { m, lado, linea }) => {
    const club = (k) => esc(equipo(p[k].id).corto);
    return m === "resultado" ? `Gana ${club(lado)}` : m === "doble" ? `${club(lado === "1X" ? "casa" : "fuera")} gana o empata`
      : m === "ambos" ? (lado === "mas" ? "Marcan los dos" : "No marcan los dos") : `${lado === "mas" ? "Más" : "Menos"} de ${n1(linea)} ${EQ[m].unidad}`;
  };
  function comoFue(p, a) {
    const x = real(p), bien = x && juicio(a.m, a.lado, a.linea)(x);
    return { cumplida: bien ?? null, hizo: !x ? "" : EQ[a.m].unidad && a.m !== "goles" ? `Hubo ${x[a.m]}` : `${p.casa.goles}-${p.fuera.goles}` };
  }
  // La mejor de cada partido: quién gana o la doble oportunidad y, de las que pagan algo razonable, la que ve más probable la casa.
  // Con las cuotas de Bet365 de tres temporadas, de cada 10 € estas devolvieron 9,87 (2.528 apuestas) y las de goles, 9,24 (1.567): los goles quedan fuera.
  // Probado con 173 partidos de diciembre de 2026, cuando aún entraban los goles: salió el 72 % (la casa decía 69) a cuota 1,38, sin ganar ni perder.
  // Ordenar por nuestra estimación salió peor (68 %).
  const PAGA_F = [1.3, 1.6];
  const buenas = (p) => apuestas(p).filter((a) => a.cuota >= PAGA_F[0] && a.cuota < PAGA_F[1]).sort((a, b) => b.q - a.q);
  // «Lo que queda»: de la jornada de ese día, solo lo que aún no ha empezado.
  const CUANDO = [["queda", "Lo que queda"], ["jornada", "Toda la jornada"], ["dia", "Solo ese día"]];
  const vigentes = (l) => (combi.A.cuando === "queda" ? l.filter((x) => x.previo) : l), sinEmpezar = (p) => p.estado === "previo" && Date.parse(p.utc) > Date.now();
  const pata = (p, a) => ({ previo: sinEmpezar(p), q: a.q, cuota: a.cuota, aprox: a.aprox, aumenta: a.m === "resultado" || a.m === "ambos", grupo: GRUPO[a.m], a, partido: `${L}${p.id}`, ...comoFue(p, a), enlace: ruta(p, a.m),
    imagen: `<span class="foto escudo">${escudo(p[a.lado === "fuera" || a.lado === "X2" ? "fuera" : "casa"].id)}</span>`, nombre: cruce(p), apuesta: textoApuesta(p, a), detalle: `${pieDe(p)}<br>Nuestra estimación: ${pct(probabilidad(p, a.m, a.lado, a.linea))}` });
  const mejor = (p) => buenas(p).find((a) => GRUPO[a.m] === "quien");
  const pataMejor = (p) => [mejor(p)].filter(Boolean).map((a) => pata(p, a));

  // Combinada de un solo partido: una apuesta de cada clase (quién gana, goles, córners y tarjetas).
  // Donde la casa no da cuota (tarjetas siempre, y todo unos días antes) se usa nuestra estimación con un margen normal.
  const GRUPO = { resultado: "quien", doble: "quien", goles: "goles", ambos: "goles", corners: "corners", tarjetas: "tarjetas" };
  const PAGA_P = { segura: [1.2, 1.5], cuota: [1.4, 1.9] };
  const NOMBRE_M = { quien: "Quién gana", goles: "Goles", corners: "Córners", tarjetas: "Tarjetas" };
  function sinCuota(p, grupo) {
    const l = [], pon = (m, lado, linea = null) => { const q = probabilidad(p, m, lado, linea); if (q) l.push({ m, lado, linea, q, cuota: 0.93 / q, aprox: true }); };
    if (grupo === "quien") { pon("resultado", "casa"); pon("resultado", "fuera"); pon("doble", "1X"); pon("doble", "X2"); }
    else {
      const [de, a] = { goles: [1.5, 4.5], corners: [6.5, 12.5], tarjetas: [1.5, 8.5] }[grupo];
      for (let x = de; x <= a; x++) { pon(grupo, "mas", x); pon(grupo, "menos", x); }
      if (grupo === "goles") { pon("ambos", "mas"); pon("ambos", "menos"); }
    }
    return l;
  }
  function combinadaPartido(p, n) {
    if (p.estado === "aplazado" || !p.est) return [];
    const [desde, hasta] = PAGA_P[combi.A.nivel], reales = apuestas(p), patas = Object.keys(NOMBRE_M).flatMap((g) => {
      const suyas = reales.filter((a) => GRUPO[a.m] === g);
      return (suyas.length ? suyas : sinCuota(p, g)).filter((a) => a.cuota >= desde && a.cuota < hasta).map((a) => ({ ...pata(p, a), nombre: NOMBRE_M[g], ...(g === "quien" ? {} : { imagen: `<span class="foto escudo icono" aria-hidden="true">${{ goles: "⚽", corners: "🚩", tarjetas: "🟨" }[g]}</span>` }) }));
    });
    const lista = elegir(patas, n, "grupo"), a = lista.find((x) => x.grupo === "quien")?.a, b = lista.find((x) => x.grupo === "goles")?.a;
    if (a && b) { // ganar y que haya goles van de la mano: no se pueden multiplicar sin más
      const f = juicio(a.m, a.lado, a.linea), g = juicio(b.m, b.lado, b.linea);
      let las2 = 0, una = 0, otra = 0;
      for (const { x, q } of marcadores(p)) { if (f(x)) una += q; if (g(x)) otra += q; if (f(x) && g(x)) las2 += q; }
      lista.factor = las2 / (una * otra);
    }
    return lista;
  }
  // Para arriesgar un poco más: quién tiene más papeletas de marcar.
  function goleadorDe(p) {
    const t = goleadores([p], "goles", { minutos: 45 })[0];
    return t && t.q >= 0.2 ? `<p class="gris peque">Si quieres arriesgar más, el que más opciones tiene de marcar es <b>${esc(t.j.nombre)}</b> (${pct(t.q)}): pide ${n2(1.05 / t.q)} o más.${t.hizo == null ? "" : t.hizo ? " ✓ Marcó." : " No marcó."}</p>` : "";
  }
  function bloqueCombinada(p) {
    const otros = D.partidos.filter((x) => terminado(x) && x.fecha < p.fecha && x.cuotas);
    return `<section class="bloque" id="combinada"><div class="combi-partido">${combi.niveles()}${combi.tarjeta({ titulo: "Combinada de este partido", campo: "partidoF", tamanos: [2, 3, 4].map((n) => [n, String(n)]), patasDe: (n) => combinadaPartido(p, n),
      texto: "Una apuesta de cada clase: quién gana, goles, córners y tarjetas.", vacio: "No hay al menos dos apuestas que paguen algo razonable.", cuales: "partidos", previas: (n) => otros.map((x) => combinadaPartido(x, n)).filter((l) => l.length === n) })}
      ${goleadorDe(p)}<p class="gris peque">«Estimada»: aún no tenemos esa cuota y la calculamos nosotros. Bet365 suele pagar menos cuando las apuestas son del mismo partido: mira lo que te da antes de apostar.</p></div></section>`;
  }
  function combinadasPorPartido() {
    const cajas = Object.keys(LIGAS).filter((l) => ligas[l]).map((l) => enLiga(l, () => {
      const c = deLiga(l, [diaC]).map((p) => [p, combinadaPartido(p, 3)]).filter(([, x]) => x.length > 1);
      return c.length ? `<section class="bloque"><h2>${LIGAS[l]}</h2><div class="combi-partidos">${c.map(([p, x]) => `<a class="partido" href="${ruta(p, "combinada")}"><div class="hora"><span>${cuando(p)}</span><b class="num">Paga ${n2(pagan(x))} · ${pct(conjunta(x))}</b></div>
        <b>${cruce(p)}</b><div class="gris peque">${x.map((y) => y.apuesta).join("<br>")}</div>${combi.estado(x)}</a>`).join("")}</div></section>` : "";
    })).join("");
    return `<p class="gris combi-fechas">Una combinada para cada partido, con quién gana, goles, córners y tarjetas. Toca una para verla entera y cambiarla.</p>${combi.niveles()}${cajas || '<p class="vacio">Este día no hay partidos con apuestas que combinar.</p>'}`;
  }
  // Las tarjetas no tienen cuota en nuestra fuente: se dice cuál es la mínima que compensa.
  function tarjetasDe(p) {
    const l = [];
    for (let x = 1.5; x <= 8.5; x++) for (const lado of ["mas", "menos"]) { const q = probabilidad(p, "tarjetas", lado, x); if (q >= 0.62 && q < 0.77) l.push({ m: "tarjetas", lado, linea: x, q }); }
    return l.sort((a, b) => b.q - a.q)[0];
  }
  function otrasOpciones(p) {
    const vistas = new Set(), l = buenas(p).filter((a) => a.m !== mejor(p)?.m && !vistas.has(a.m) && vistas.add(a.m)).slice(0, 3), t = tarjetasDe(p);
    const linea = (a, precio) => { const r = comoFue(p, a); return `<li><span>${textoApuesta(p, a)}${r.cumplida == null ? "" : ` ${sello(r.cumplida, r.hizo)}`}</span><b class="num">${precio}</b></li>`; };
    return `<li class="titulo">${cruce(p)}</li>${l.map((a) => linea(a, n2(a.cuota))).join("")}${t ? linea(t, `pide ${n2(1.05 / t.q)} o más`) : ""}`;
  }
  const deLiga = (l, dias) => enLiga(l, () => D.partidos.filter((p) => dias.includes(p.fecha) && p.estado !== "aplazado"));
  const mejores = (l, d, n, f = (x) => x) => elegir(f(enLiga(l, () => deLiga(l, d).flatMap(pataMejor))), n, "partido");
  function combinadasPorLiga(dias) {
    const entera = combi.A.cuando !== "dia", grupo = (d) => (entera ? jornada(d) : [d]), hoy = grupo(diaC), cuales = entera ? "jornadas" : "días";
    const pasados = [...new Map(dias.map((d) => [grupo(d)[0], grupo(d)])).values()].filter((g) => g.at(-1) < hoy[0] && g[0] >= dias[0]);
    const todas = (g, n, f) => elegir(Object.keys(LIGAS).filter((l) => ligas[l]).flatMap((l) => mejores(l, g, 99, f)), n, "partido");
    const juntas = `<div class="bloque combi-liga">${combi.tarjeta({ titulo: entera ? "Lo mejor de la jornada" : "Lo mejor del día", texto: "Las apuestas más probables de todas las ligas y copas, cada una de un partido distinto.", campo: "juntas", tamanos: [2, 3, 4, 5, 6].map((n) => [n, String(n)]), cuales,
      patasDe: (n) => todas(hoy, n, vigentes), previas: (n) => pasados.map((g) => todas(g, n)).filter((x) => x.length === n && x.every((y) => y.cumplida != null)), vacio: "Aún no hay dos partidos con una apuesta así. Las cuotas suelen salir uno o dos días antes." })}</div>`;
    const cajas = Object.keys(LIGAS).filter((l) => ligas[l]).flatMap((l) => {
      const partidos = deLiga(l, hoy).filter((p) => combi.A.cuando !== "queda" || sinEmpezar(p));
      if (!partidos.length) return [];
      const lista = mejores(l, hoy, 99, vigentes), previos = (n) => pasados.map((g) => mejores(l, g, n)).filter((x) => x.length > 1 && (n === 99 || x.length === n) && x.every((y) => y.cumplida != null));
      const tamanos = [2, 3, 4].filter((n) => n < lista.length).map((n) => [n, String(n)]);
      const faltan = enLiga(l, () => partidos.filter((p) => sinEmpezar(p) && !apuestas(p).length).length);
      const caja = combi.tarjeta({ titulo: LIGAS[l], texto: lista.length < partidos.length ? `${lista.length} de sus ${partidos.length} partidos ${lista.length === 1 ? "tiene" : "tienen"} una apuesta así.${faltan ? ` Faltan las cuotas de ${faltan}: salen uno o dos días antes.` : ""}` : "", campo: "liga", tamanos: [...tamanos, [99, `Todos (${lista.length})`]],
        patasDe: (n) => mejores(l, hoy, n, vigentes), cuales, previas: previos, vacio: partidos.length < 2 ? "Solo hay un partido: no hay nada que combinar." : faltan ? "Aún no hay dos partidos con una apuesta así. Las cuotas suelen salir uno o dos días antes." : "No hay dos partidos con una apuesta así." });
      const mas = enLiga(l, () => partidos.filter((p) => p.cuotas).map(otrasOpciones).join(""));
      return [`<div class="combi-liga">${caja}${mas ? `<details class="panel"><summary>Otras apuestas de cada partido</summary><ul class="otras">${mas}</ul><p class="gris peque">En las tarjetas no tenemos la cuota: solo compensa si te pagan lo que pone o más.</p></details>` : ""}</div>`];
    });
    return `<div class="tipo">${combi.selector("cuando", CUANDO, "Cuándo")}</div>
      ${entera ? `<p class="gris peque combi-fechas">Del ${esc(deDia(hoy[0], { weekday: "long", day: "numeric" }))} al ${esc(deDia(hoy.at(-1), { weekday: "long", day: "numeric", month: "long" }).replace(",", ""))}.</p>` : ""}
      <p class="gris combi-fechas">Una apuesta por partido: quién gana o la doble oportunidad, la más probable de las que pagan entre ${n2(PAGA_F[0])} y ${n2(PAGA_F[1])}. Las de goles devolvían menos en tres temporadas con cuotas de Bet365. Si lleva una doble oportunidad, Bet365 no da su aumento.</p>${cajas.length > 1 ? juntas : ""}<div class="duo bloque">${cajas.join("") || '<p class="vacio">No quedan partidos por jugar.</p>'}</div>`;
  }

  const patasDe = (dias) => Object.keys(ligas).flatMap((l) => enLiga(l, () => D.partidos.filter((p) => dias.includes(p.fecha) && p.estado !== "aplazado").flatMap((p) => {
    const casa = favoritoCasa(p.cuotas?.gana), x = casa ? { l: casa.lado, id: ladoCasa(p, casa.lado), q: casa.q } : pronostico(p);
    if (casa && casa.cuota < 1.2) return []; // no compensa
    return [{ previo: sinEmpezar(p), q: x.q, cuota: casa?.cuota, aumenta: true, partido: `${l}${p.id}`, cumplida: p.estado === "final" ? signoReal(p) === x.l : null, hizo: `${p.casa.goles}-${p.fuera.goles}`, enlace: ruta(p, "resultado"),
      imagen: `<span class="foto escudo">${escudo(x.id ?? p.casa.id)}</span>`, nombre: x.id ? esc(equipo(x.id).corto) : cruce(p), apuesta: x.id ? "Gana" : "Empate",
      detalle: `${x.id ? `${ladoDe(p, x.id) === "casa" ? "vs" : "en"} ${esc(equipo(rivalDe(p, x.id)).corto)} · ` : ""}${pieDe(p)}<br>Nuestra estimación: ${pct(probabilidad(p, "resultado", x.l))}` }];
  })));
  function combinadasDeGanadores(dias) {
    const entera = combi.A.cuando !== "dia", grupo = (d) => (entera ? jornada(d) : [d]);
    // Combinadas ya jugadas, para el historial: días o jornadas anteriores completos.
    const pasados = [...new Map(dias.map((d) => [grupo(d)[0], grupo(d)])).values()].filter((g) => g.at(-1) < grupo(diaC)[0] && g[0] >= dias[0]);
    const claras = (g, minimo) => patasDe(g).filter((x) => x.q >= minimo), hoy = (minimo) => vigentes(claras(grupo(diaC), minimo)), hay = (l) => l.every((x) => x.cumplida != null);
    return `<div class="tipo">${combi.selector("cuando", CUANDO, "Cuándo")}</div>
      ${entera ? `<p class="gris peque combi-fechas">Del ${esc(deDia(jornada(diaC)[0], { weekday: "long", day: "numeric" }))} al ${esc(deDia(jornada(diaC).at(-1), { weekday: "long", day: "numeric", month: "long" }).replace(",", ""))}.</p>` : ""}
      <div class="duo bloque">
      ${combi.tarjeta({ titulo: entera ? "Ganadores de la jornada" : "Ganadores del día", texto: "Solo favoritos con un 55 % o más, de todas las ligas y copas.", campo: "fut", tamanos: [2, 3, 4, 5].map((n) => [n, String(n)]),
        patasDe: (n) => elegir(hoy(0.55), n, "partido"), cuales: entera ? "jornadas" : "días", previas: (n) => pasados.map((g) => elegir(claras(g, 0.55), n, "partido")).filter((l) => l.length === n && hay(l)),
        vacio: `No hay al menos dos favoritos claros que paguen algo, así que no merece la pena.${!entera && claras(jornada(diaC), 0.55).length > 1 ? " Prueba con la jornada." : ""}` })}
      ${combi.tarjeta({ titulo: "🤪 Combinada loca", texto: "Todos los partidos en los que alguien llega al 50 %. Lo normal es que falle alguno.", campo: "loca", tamanos: [[1, ""]],
        patasDe: () => hoy(0.5).sort((a, b) => b.q - a.q), cuales: entera ? "jornadas" : "días", previas: () => pasados.map((g) => claras(g, 0.5)).filter((l) => l.length > 1 && hay(l)), vacio: "No hay al menos dos partidos con un favorito." })}
      </div>`;
  }
  function vistaCombinadas() {
    const cabecera = `<div class="cabecera portada">${selector("futbol")}<h1>Combinadas</h1></div>`;
    if (Object.keys(ligas).length < Object.keys(LIGAS).length && !intentadas) {
      vista.innerHTML = `${cabecera}<p class="vacio">Cargando las ligas y copas…</p>`;
      return cargarTodas().then(() => { intentadas = true; if (location.hash.startsWith("#/futbol/combinadas")) repintar(); });
    }
    // Las copas guardan partidos de hace semanas: aquí solo cuentan los días de los que también tenemos ligas.
    const desde = Object.values(ligas).filter((x) => !x.copa).flatMap((x) => x.dias.slice(0, 1)).sort()[0] ?? "";
    const todos = Object.values(ligas).flatMap((x) => x.partidos).filter((p) => p.fecha >= desde), dias = [...new Set(todos.map((p) => p.fecha))].sort(), faltan = Object.keys(LIGAS).filter((l) => !ligas[l]);
    if (!dias.length) { vista.innerHTML = `${cabecera}<p class="vacio">No hay partidos estos días.</p>`; return; }
    if (!dias.includes(diaC)) diaC = (todos.filter(pendiente).sort((a, b) => a.utc.localeCompare(b.utc))[0] ?? todos.at(-1)).fecha;
    vista.innerHTML = `${cabecera}
      <div class="tira" role="group" aria-label="Día">${dias.map((d) => { const n = todos.filter((p) => p.fecha === d).length; return `<button class="pildora" data-f-dia-c="${d}" data-foco="fdc-${d}" ${pulsado(d === diaC)}>${esc(deDia(d, { weekday: "short", day: "numeric", month: "short" }))}<small>${n} ${n === 1 ? "partido" : "partidos"}</small></button>`; }).join("")}</div>
      <div class="tipo-f">${combi.selector("verF", [["partido", "Por partido"], ["liga", "Jornada"], ["ganadores", "Ganadores"]], "Qué combinadas")}</div>
      ${faltan.length ? `<p class="azar">Ahora mismo faltan: ${faltan.map((l) => LIGAS[l]).join(", ")}.</p>` : ""}
      <p class="azar">${NOTA_COMBI}</p>
      ${combi.A.verF === "partido" ? combinadasPorPartido() : combi.A.verF === "liga" ? combinadasPorLiga(dias) : combinadasDeGanadores(dias)}`;
  }

  /* ---------- ficha del jugador ---------- */
  let previa = null;
  function vistaJugador(id, m, lado, idPartido) {
    const j = D.porId.get(Number(id));
    if (!j) return false;
    if (!JUG[m]) m = j.puesto === "P" ? "paradas" : "goles";
    const pasado = D.partidos.find((p) => p.id === idPartido && terminado(p) && deJugador(j, p)), p = pasado ?? proximo(j.equipo), guardada = mia(p, j.id, m);
    const base = ficha?.j.id === j.id ? ficha : previa?.id === j.id ? previa : {};
    const actual = antesDe(j.actual, pasado);
    ficha = { sede: "todas", minutos: 0, periodo: "10", ...base, j, m, p, actual, real: pasado ? deJugador(j, pasado) : null, lado: lado === "menos" ? "menos" : "mas",
      linea: guardada?.linea ?? lineaJ(m, (actual.length >= 8 ? actual : [...actual, ...j.anterior]).map(JUG[m].de)), propia: guardada };
    pintarFicha();
    return true;
  }
  const partidosDe = (k) => { const f = { sede: ficha.sede, minutos: ficha.minutos }; return recorte({ actual: filtrar(ficha.actual, f), anterior: filtrar(ficha.j.anterior, f) }, k); };
  function contextoJ() {
    const { j, m, lado, linea, p, actual } = ficha, items = [], de = JUG[m].de;
    const frase = (l) => { const a = aciertos(l.map(de), linea, lado); return `${a.si} de ${a.total} (${pct(a.tasa)}), ${l.reduce((s, x) => s + de(x), 0)} ${JUG[m].varios}`; };
    const falta = p && !ficha.real && ausente(p, j);
    if (falta) items.push(["Disponibilidad", motivoAusencia(falta)]);
    if (actual.length) {
      const r = seguidos(actual.map((x) => (lado === "mas") === (de(x) > linea)));
      items.push(["Partidos seguidos cumpliendo", `${r.actual} ahora; ${r.larga} como máximo esta temporada`]);
      items.push(["Titular", `${actual.filter((x) => x.titular).length} de ${actual.length} partidos jugados; ${Math.round(media(actual.slice(0, 5).map((x) => x.min)))} minutos en los últimos 5`]);
      if (["goles", "ga", "asis"].includes(m)) items.push(["Remate", `${n1(media(actual.map((x) => x.tiros)))} tiros por partido, ${n1(media(actual.map((x) => x.puerta)))} a puerta`]);
    }
    if (p) {
      const enCasa = ficha.real ? Boolean(ficha.real.casa) : p.casa.id === j.equipo, rival = enCasa ? p.fuera.id : p.casa.id, sede = actual.filter((x) => Boolean(x.casa) === enCasa);
      if (sede.length) items.push([enCasa ? "En casa esta temporada" : "Fuera esta temporada", frase(sede)]);
      const duelosJ = [...actual, ...j.anterior].filter((x) => x.rival === rival);
      items.push([`Contra ${equipo(rival).corto}, dos temporadas`, duelosJ.length ? frase(duelosJ) : "Sin partidos"]);
      // Lo que permite el rival, comparado con el resto de la liga.
      const saca = { goles: (x) => x.gc, ga: (x) => x.gc, asis: (x) => x.gc, tiros: (x) => x.ajenos.tiros, puerta: (x) => x.ajenos.puerta, faltas: (x) => x.ajenos.faltas, recibidas: (x) => x.propios.faltas, tarjeta: (x) => x.ajenos.amarillas, paradas: (x) => x.propios.puerta }[m];
      const que = { goles: "goles recibidos", ga: "goles recibidos", asis: "goles recibidos", tiros: "tiros recibidos", puerta: "tiros a puerta recibidos", faltas: "faltas que le hacen", recibidas: "faltas que comete", tarjeta: "amarillas de sus rivales", paradas: "tiros a puerta que hace" }[m];
      const medias = (D.participan ?? Object.keys(D.deEquipo.actual)).map((id) => [Number(id), media(antesDe(D.deEquipo.actual[id] ?? [], p).map(saca).filter((v) => v != null))]).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]);
      const puesto = medias.findIndex(([id]) => id === rival);
      if (puesto >= 0) items.push([`${equipo(rival).corto}: ${que}`, `${n1(medias[puesto][1])} por partido, ${puesto + 1}.º que más de ${medias.length}`]);
    }
    return items.map(([t, v]) => `<li><b>${esc(t)}</b>${esc(v)}</li>`).join("");
  }
  function pintarFicha() {
    const { j, m, lado, linea, p, periodo, real: r } = ficha, de = JUG[m].de, elegidos = partidosDe(periodo), valores = elegidos.map(de), si = JUG[m].si;
    const enCasa = p && (r ? Boolean(r.casa) : p.casa.id === j.equipo), rival = p && (enCasa ? p.fuera.id : p.casa.id);
    const q = p && lado === "mas" && linea === 0.5 && probJugador(p, j.id, m), cuota = ficha.propia?.cuotas?.[lado], nec = cuota && necesario(cuota);
    const hizo = r && de(r), bien = r && hizo !== linea ? (lado === "mas") === (hizo > linea) : null, temp = aciertos(partidosDe("temp").map(de), linea, lado);
    vista.innerHTML = `<button class="volver" data-volver="#/futbol/tendencias">‹ Volver</button>
      <div class="ficha-cab portada"><span class="foto escudo">${escudo(j.equipo)}</span><div><h1>${esc(j.nombre)} ${p ? etiquetaAusente(p, j) : ""}${etiquetaTarjetero(ficha.actual)}</h1><p class="gris">${esc(equipo(j.equipo).nombre)}${j.puesto ? ` · ${PUESTO[j.puesto]}` : ""}</p>
        <p>${r ? `${p.fase === "final" ? "Jugó contra" : enCasa ? "Recibió a" : "Visitó a"} ${esc(equipo(rival).nombre)}, ${diaCorto(p.fecha)}. Datos de antes del partido.` : p ? `${p.fase === "final" ? "Juega contra" : enCasa ? "Recibe a" : "Visita a"} ${esc(equipo(rival).nombre)}, ${esc(diaLocal(p.utc))}, ${horaDe(p)}` : "Sin partido en los próximos días"}</p></div></div>
      <div class="tira" role="group" aria-label="Estadística">${Object.entries(JUG).filter(([, x]) => Boolean(x.portero) === (j.puesto === "P") || (!x.portero && ["faltas", "tarjeta"].includes(x.corto.toLowerCase()))).map(([k, x]) => `<button class="pildora" data-f-stat="${k}" data-foco="fj-${k}" ${pulsado(k === m)}>${x.corto}</button>`).join("")}</div>
      <div class="ficha"><div><section class="panel"><h2><span class="lado ${lado}">${apuestaJ(m, lado, linea)}</span></h2>
        <div class="periodos" role="group" aria-label="Periodo">${PERIODOS.map((k) => { const a = aciertos(partidosDe(k).map(de), linea, lado); return `<button data-f-periodo-j="${k}" data-foco="fjp-${k}" ${pulsado(k === periodo)}><small>${nombrePeriodo(k)}</small><b>${pct(a.tasa)}</b><small class="num">${a.si}/${a.total}</small></button>`; }).join("")}</div>
        ${valores.length ? `<div class="resumen"><span>Total <b>${valores.reduce((a, b) => a + b, 0)}</b></span><span>Media <b>${n1(media(valores))}</b></span><span>Minutos <b>${Math.round(media(elegidos.map((x) => x.min)))}</b></span></div><div class="grafico" id="f-grafico"></div>
        <div class="leyenda"><span class="lado">${si ? "Sí" : "Por encima de la línea"}</span><span class="lado menos">${si ? "No" : "Por debajo"}</span></div>` : '<p class="vacio">Ningún partido cumple estos filtros.</p>'}
        <div class="filtros-ficha"><label class="campo">Sede<select data-f-ficha="sede" data-foco="fjs">${opcion("todas", "Todas", ficha.sede)}${opcion("casa", "En casa", ficha.sede)}${opcion("fuera", "Fuera", ficha.sede)}</select></label>
          <label class="campo">Minutos jugados<select data-f-ficha="minutos" data-foco="fjm">${[0, 30, 45, 60, 75, 90].map((x) => opcion(x, x ? `${x} o más` : "Todos", ficha.minutos)).join("")}</select></label></div></section>
        <section class="panel"><h2>Partido a partido</h2><div class="tabla"><table><thead><tr><th>Partido</th><th>Res.</th><th>MIN</th><th>${JUG[m].corto}</th>${m === "goles" ? "" : "<th>Goles</th>"}${m === "asis" ? "" : "<th>Asist.</th>"}<th>Tiros</th><th>Faltas</th><th>Tarj.</th></tr></thead><tbody>
          ${elegidos.slice(0, 60).map((x) => `<tr><td>${diaCorto(x.fecha)} · ${x.casa ? "vs" : "en"} ${esc(equipo(x.rival).tri)}${x.eu ? ` ${EU}` : ""}</td><td>${x.gf}-${x.gc}</td><td>${x.min}${x.titular ? "" : "*"}</td><td class="clave"><span class="lado ${de(x) > linea ? "" : "menos"}">${de(x)}</span></td>${m === "goles" ? "" : `<td>${x.goles}</td>`}${m === "asis" ? "" : `<td>${x.asis}</td>`}<td>${x.puerta}/${x.tiros}</td><td>${x.faltas}</td><td>${x.rojas ? "Roja" : x.amarillas || ""}</td></tr>`).join("")}</tbody></table></div><p class="gris peque" style="margin-top:14px">* Salió desde el banquillo. Tiros: a puerta/totales.</p></section></div>
      <div class="lado-derecho"><section class="panel linea-panel">${r ? `<p>${sello(bien, `${bien == null ? "Se devuelve" : bien ? "Cumplida" : "Fallada"}: hizo ${hizo} ${hizo === 1 ? JUG[m].uno : JUG[m].varios}`)}</p>` : ""}
        <div class="segmento" role="group" aria-label="Lado">${["mas", "menos"].map((l) => `<button data-f-lado-j="${l}" data-foco="fjl-${l}" ${pulsado(l === lado)}><span class="lado ${l}">${si && linea === 0.5 ? (l === "mas" ? "Sí" : "No") : l === "mas" ? "Más" : "Menos"}</span></button>`).join("")}</div>
        ${si || !p ? "" : `<div class="campo">Línea<div class="paso"><button data-f-paso-j="-1" data-foco="fj-" aria-label="Bajar la línea">−</button><input id="f-linea-j" data-foco="fj-linea" inputmode="decimal" aria-label="Línea" value="${n1(linea)}"><button data-f-paso-j="1" data-foco="fj+" aria-label="Subir la línea">+</button></div></div>${ficha.propia?.linea != null ? '<button class="enlace" data-f-estimada-j>Volver a la línea estimada</button>' : '<p class="gris peque">Línea estimada con su temporada. Cámbiala por la de tu casa.</p>'}`}
        ${p ? `<label class="campo">Cuota<input id="f-cuota-j" data-foco="fj-cuota" inputmode="decimal" placeholder="Ej.: 2,50" value="${cuota ? n2(cuota) : ""}"></label>` : ""}
        <p class="veredicto">${q ? `<b>Estimación: ${pct(q)} si juega</b> <span class="gris">(cuota justa ${cuotaJusta(q)})</span><br>` : ""}${nec ? `<b>Con esa cuota necesitas acertar el ${n1(nec * 100)} %</b>${q ? ` <span class="gris">(valor ${q * cuota >= 1 ? "+" : "−"}${pct(Math.abs(q * cuota - 1))})</span>` : ""}<br>` : ""}<span class="gris">Temporada ${D.temporada}: ${pct(temp.tasa)} (${temp.si} de ${temp.total})</span></p></section>
        <section class="panel"><h2>Contexto</h2><ul class="contexto">${contextoJ()}</ul></section></div></div>`;
    graficoJ();
  }
  function graficoJ() {
    const caja = document.querySelector("#f-grafico");
    if (!caja) return;
    const { m, linea } = ficha, de = JUG[m].de;
    dibujarBarras(caja, partidosDe(ficha.periodo).slice().reverse().map((x) => ({ v: de(x), cifra: de(x), rival: esc(equipo(x.rival).tri), fecha: diaCorto(x.fecha), titulo: esc(`${diaCorto(x.fecha)}, ${equipo(x.rival).corto}: ${de(x)}`),
      globo: `<b>${de(x)} ${de(x) === 1 ? JUG[m].uno : JUG[m].varios}</b><br>${esc(deDia(x.fecha, { day: "numeric", month: "short", year: "numeric" }))} · ${x.casa ? "vs" : "en"} ${esc(equipo(x.rival).corto)}${x.eu ? ", Europa" : ""} (${x.gf}-${x.gc})<br>${x.min} min · ${x.puerta} de ${x.tiros} tiros a puerta` })),
      linea, { alto: 230, textoLinea: JUG[m].si ? "" : n1(linea) });
  }

  /* ---------- rutas e interacción ---------- */
  const TITULOS = { tendencias: "Tendencias", combinadas: "Combinadas" };
  /* ---------- parejas: quién asiste a quién ---------- */
  // D.goles: los de esta temporada, sin penaltis ni en propia: [fecha, equipo, goleador, asistente o 0].
  const PROPINA_PAREJA = 40, ASISTIDO = 0.7; // probado con 834 partidos: con 40 acierta algo más que con 12
  const golesDe = (p, g) => (D.goles ?? []).filter((x) => x[2] === g.id && x[1] === g.equipo && x[3] && (p.estado !== "final" || x[0] < p.fecha));
  function reparteAsistencia(p, a, g, otros) { // de los goles de `g` con pase, qué parte se los da `a`
    const de = (j) => -Math.log(1 - (probJugador(p, j.id, "asis") ?? 0)), base = de(a) / (otros.reduce((s, x) => s + de(x.j), 0) || 1);
    const suyos = golesDe(p, g);
    return (suyos.filter((x) => x[3] === a.id).length + PROPINA_PAREJA * base) / (suyos.length + PROPINA_PAREJA);
  }
  // La apuesta: que uno dé una asistencia y el otro marque, aunque no sea en el mismo gol.
  function parejas(partidos, { texto = "", sede = "todas", minutos = 45, sinAusentes = true } = {}) {
    const lista = [], t = sinTildes(texto.trim());
    for (const p of partidos) for (const lado of ["casa", "fuera"]) {
      if (sede !== "todas" && sede !== lado) continue;
      const l = goleadores([p], "goles", { sede: lado, minutos: Math.max(minutos, 30), sinAusentes });
      for (const g of l) {
        const otros = l.filter((x) => x.j !== g.j), suyos = golesDe(p, g.j), marca = -Math.log(1 - g.q);
        for (const a of otros) {
          const pase = -Math.log(1 - (probJugador(p, a.j.id, "asis") ?? 0)), veces = suyos.filter((x) => x[3] === a.j.id);
          if (!pase || (t && !g.j.busqueda.includes(t) && !a.j.busqueda.includes(t))) continue;
          const juntos = Math.min(marca * ASISTIDO * reparteAsistencia(p, a.j, g.j, otros), pase, marca);
          const q = 1 - Math.exp(-pase) - Math.exp(-marca) + Math.exp(juntos - pase - marca), hizo = terminado(p) ? [deJugador(a.j, p), deJugador(g.j, p)] : null;
          lista.push({ p, lado, a: a.j, g: g.j, q, veces: veces.length, ultima: veces.map((x) => x[0]).sort().at(-1), de: suyos.length, hizo: hizo && hizo[0]?.asis > 0 && hizo[1]?.goles > 0 });
        }
      }
    }
    return lista.sort((x, y) => y.q - x.q);
  }
  // En Segunda no se publica quién da cada pase: D.goles_deducidos dice que solo están los que no dejan dudas (ver futbol.py).
  const vecesJuntos = (t) => (t.veces ? `${t.veces} ${t.veces === 1 ? "gol" : "goles"} juntos` : D.goles_deducidos ? "Ningún gol juntos que sepamos" : "Ningún gol juntos");
  const avisoGoles = () => (D.goles_faltan ? ` Aún faltan por repasar ${D.goles_faltan} partidos de esta temporada: se completan solos en cada actualización.` : "");
  function filaPareja(t) {
    const { p, a, g } = t;
    return `<a class="tendencia pareja ${t.hizo ? "cumplida" : ""}" href="${ruta(p, "parejas")}"><span class="foto escudo">${escudo(p[t.lado].id)}</span>
      <div><div class="nombre">${esc(a.nombre)} → ${esc(g.nombre)}</div><div>${pct(t.q)} <span class="gris">de que asista uno y marque el otro</span></div><div class="gris peque">${cruce(p)} · ${cuando(p)}</div>${t.hizo == null ? "" : sello(t.hizo, t.hizo ? "Se cumplió" : "No se cumplió")}</div>
      <div class="racha"><b>${vecesJuntos(t)}</b><div class="gris peque">${t.veces ? `El último, el ${esc(diaCorto(t.ultima))}. ` : ""}${D.goles_deducidos ? (t.de ? `De ${esc(g.nombre)} sabemos quién le dio ${t.de} ${t.de === 1 ? "gol" : "goles"}` : `De ${esc(g.nombre)} no sabemos quién le asiste`) : `A ${esc(g.nombre)} le han asistido ${t.de} ${t.de === 1 ? "gol" : "goles"}`}.</div></div>
      <div class="tasas num"><div>${cuotaJusta(t.q)}<small>cuota justa</small></div></div></a>`;
  }
  function tablaParejas(p) {
    const l = D.goles?.length ? parejas([p]) : [];
    if (!l.length) return "";
    const juntas = l.filter((t) => t.veces).sort((x, y) => y.veces - x.veces || y.q - x.q).slice(0, 5), ver = [...new Set([...l.slice(0, 6), ...juntas, ...l.filter((t) => t.hizo)])].sort((x, y) => y.q - x.q);
    return `<section class="panel" id="parejas"><h2>Parejas: uno asiste y el otro marca</h2>
      <div class="tabla"><table><thead><tr><th>Asiste → marca</th><th>Prob.</th><th title="Goles esta temporada en los que uno asistió al otro">Juntos</th><th>Cuota justa</th></tr></thead><tbody>
      ${ver.map((t) => `<tr class="${t.hizo ? "cumplida" : ""}"><td>${esc(t.a.nombre)} → <b>${esc(t.g.nombre)}</b> <span class="peque">${esc(equipo(p[t.lado].id).tri)}</span>${t.hizo ? " ✓" : ""}</td><td class="clave">${pct(t.q)}</td><td>${t.veces || "–"}</td><td>${cuotaJusta(t.q)}</td></tr>`).join("")}
      </tbody></table></div><p class="gris peque">«Juntos»: goles de esta temporada en los que el primero le dio el pase al segundo. La probabilidad es que uno asista y el otro marque en el partido, aunque no sea en el mismo gol.${D.goles_deducidos ? ` En ${esc(D.nombre)} no se publica quién da cada pase: solo contamos los goles que no dejan dudas.` : ""}${avisoGoles()}</p></section>`;
  }
  const simf = crearSimuladorFutbol({ esc, n1, n2, pct, pulsado, opcion, vista, datos: () => D, dia: () => dia, ponerDia: (d) => { dia = d; }, dias: () => tiraDias(), ligas: () => tiraLigas(), equipo, escudo, cruce, cuando,
    marcadores, conteos, probJugador, goleadores, ausente, sinEmpezar, historia, reparteAsistencia, ruta, rutaSim, rutaJ, etiquetaAusente });

  async function pintar(partes) {
    const [seccion = "partidos", a, ...resto] = partes, conLiga = seccion === "partido" || seccion === "jugador" || (seccion === "simulador" && Boolean(a)), ruta = location.hash;
    if (conLiga && LIGAS[a]) L = a;
    if (!ligas[L]) {
      vista.innerHTML = `${conLiga ? "" : `<div class="cabecera portada">${selector("futbol")}<h1>${TITULOS[seccion] ?? "Partidos"}</h1></div>`}<p class="vacio">Cargando ${LIGAS[L]}…</p>`;
      const pedida = L;
      let error = "";
      try { if (!(await cargar(pedida))) error = "Los datos de fútbol todavía no están listos. La primera descarga tarda unos minutos."; }
      catch (e) { console.error(e); error = "No se han podido cargar los datos de fútbol. Comprueba tu conexión y recarga."; }
      if (location.hash !== ruta || pedida !== L) return;
      if (error) { vista.innerHTML = `${conLiga ? "" : `<div class="cabecera portada">${selector("futbol")}<h1>${TITULOS[seccion] ?? "Partidos"}</h1></div>`}<p class="vacio">${error}</p>`; return; }
      return repintar();
    }
    D = ligas[L];
    elegirDia();
    let espera;
    const bien = seccion === "partidos" ? (vistaPartidos(), true) : seccion === "tendencias" ? (vistaTendencias(), true)
      : seccion === "combinadas" ? (espera = vistaCombinadas(), true) : seccion === "partido" ? vistaPartido(...resto) : seccion === "jugador" ? vistaJugador(...resto) : seccion === "simulador" ? simf.pintar(resto[0]) : false;
    if (!bien) vista.innerHTML = '<p class="vacio">No encuentro esa página. <a href="#/futbol/partidos"><u>Ver partidos</u></a></p>';
    return espera;
  }
  // Si el enlace era de una apuesta concreta (…/partido/liga/id/apuesta), la página se abre por esa parte.
  function situar() {
    const [, , seccion, , , m] = location.hash.split("/"), caja = seccion === "partido" && m && document.querySelector({ parejas: "#parejas", combinada: "#combinada" }[m] ?? "#analisis");
    if (caja) scrollTo(0, caja.getBoundingClientRect().top + scrollY - document.querySelector(".barra").offsetHeight - 12);
  }
  const cambiarRuta = (r) => history.replaceState(null, "", r);
  const rutaFicha = (m, lado) => rutaJ(ficha.j, m, lado, ficha.real ? ficha.p : null);
  const limitar = (x, [a, b]) => Math.min(Math.max(x, a), b);
  function ponerLinea(x) { // en el hándicap, x llega desde el equipo elegido
    const h = limitar(x, EQ[E.m].rango);
    guardarMia(E.p, "eq", E.m, { linea: E.m === "handicap" && E.lado === "fuera" ? -h : h }); repintar();
  }
  const propiaDe = () => (E.m === "handicap" && E.lado === "fuera" ? -E.linea : E.linea);
  const ponerLineaJ = (x) => { guardarMia(ficha.p, ficha.j.id, ficha.m, { linea: limitar(x, [0.5, 20]) }); repintar(); };
  function clic(d, b) {
    if (simf.clic(d)) repintar();
    else if (d.fLiga || d.fDia) {
      if (d.fLiga) { L = d.fLiga; F.partido = ""; } else dia = d.fDia;
      F.tope = 40;
      if (location.hash.startsWith("#/futbol/simulador")) cambiarRuta("#/futbol/simulador"); // sin el partido que se veía
      repintar();
    }
    else if (d.fDiaC) { diaC = d.fDiaC; repintar(); }
    else if (d.fTipo) { F.tipo = d.fTipo; F.tope = 40; repintar(); }
    else if (d.fMercado) { cambiarRuta(ruta(E.p, d.fMercado)); repintar(); }
    else if (d.fLado) { E.lados[E.m] = d.fLado; repintar(); }
    else if (d.fPeriodo) { E.periodo = d.fPeriodo; repintar(); }
    else if (d.fPaso) ponerLinea(propiaDe() + Number(d.fPaso));
    else if ("fEstimada" in d) { guardarMia(E.p, "eq", E.m, { linea: undefined }); repintar(); }
    else if (d.fStat) { cambiarRuta(rutaFicha(d.fStat, "mas")); repintar(); }
    else if (d.fLadoJ) { cambiarRuta(rutaFicha(ficha.m, d.fLadoJ)); repintar(); }
    else if (d.fPeriodoJ) { ficha.periodo = d.fPeriodoJ; repintar(); }
    else if (d.fPasoJ) ponerLineaJ(ficha.linea + Number(d.fPasoJ));
    else if ("fEstimadaJ" in d) { guardarMia(ficha.p, ficha.j.id, ficha.m, { linea: undefined }); repintar(); }
    else if ("fTodos" in d) { F.partido = ""; F.tope = 40; repintar(); }
    else if ("fMas" in d) { F.tope += 40; pintarLista(); }
    else if (d.fFiltro) { F[d.fFiltro] = d.valor; for (const x of b.parentElement.children) x.setAttribute("aria-pressed", x === b); F.tope = 40; pintarLista(); }
    else return false;
    return true;
  }
  const lado5 = (x) => Math.round(x * 2) / 2;
  function cambio(t) {
    if (simf.cambio(t)) { repintar(); return true; }
    const x = aNumero(String(t.value).replace("−", "-"));
    if (t.dataset.fCuotaT) {
      const p = D.partidos.find((y) => y.id === t.dataset.partido), id = Number(t.dataset.fCuotaT);
      guardarMia(p, id, "tarjeta", { cuotas: { ...mia(p, id, "tarjeta")?.cuotas, mas: x > 1 ? x : undefined } });
      repintar();
    } else if (t.id === "f-linea") { if (x == null) repintar(); else ponerLinea(lado5(x)); }
    else if (t.id === "f-linea-j") { if (x == null) repintar(); else ponerLineaJ(lado5(x)); }
    else if (t.id === "f-cuota") { guardarMia(E.p, "eq", E.m, { cuotas: { ...mia(E.p, "eq", E.m)?.cuotas, [E.lado]: x > 1 ? x : undefined } }); repintar(); }
    else if (t.id === "f-cuota-j") { guardarMia(ficha.p, ficha.j.id, ficha.m, { cuotas: { ...ficha.propia?.cuotas, [ficha.lado]: x > 1 ? x : undefined } }); repintar(); }
    else if (t.dataset.fFicha) { ficha[t.dataset.fFicha] = t.dataset.fFicha === "minutos" ? Number(t.value) : t.value; repintar(); }
    else if (t.matches("select[data-f-filtro]")) { F[t.dataset.fFiltro] = t.value; F.tope = 40; pintarLista(); }
    else return Boolean(t.dataset.fFiltro);
    return true;
  }
  function entrada(t) {
    const campo = t.dataset.fFiltro;
    if (!campo || t.tagName !== "INPUT") return false;
    F[campo] = t.type === "checkbox" ? t.checked : t.type === "range" ? Number(t.value) : t.value;
    if (t.type === "range") t.parentElement.querySelector("output").textContent = campo === "rachaMin" ? `${F.rachaMin} de 10` : `${F.minutos} o más`;
    F.tope = 40; pintarLista();
    return true;
  }
  // Quien juega liga y Europa sale una vez, con su liga: LIGAS va antes que las copas.
  const buscar = (texto) => [...new Map(Object.keys(LIGAS).filter((l) => ligas[l]).reverse().flatMap((l) => { const d = ligas[l]; return d.jugadores.filter((j) => j.busqueda.includes(texto)).map((j) => [j.id, { nombre: j.nombre, detalle: d.equipos[j.equipo]?.corto ?? "", n: j.actual.length, ruta: `#/futbol/jugador/${l}/${j.id}/${j.puesto === "P" ? "paradas" : "goles"}` }]); })).values()].sort((a, b) => b.n - a.n).slice(0, 8);
  const redibujar = () => { if (document.querySelector("#f-grafico")) graficoJ(); if (document.querySelector("[data-f-grafico]")) graficos(); };
  const estado = () => ({ L, dia, diaC, F, E: E && { id: E.id, periodo: E.periodo, lados: E.lados }, ficha: ficha && { id: ficha.j.id, sede: ficha.sede, minutos: ficha.minutos, periodo: ficha.periodo } });
  function recuperar(v) {
    if (!v) return;
    if (LIGAS[v.L]) L = v.L;
    dia = v.dia; diaC = v.diaC; Object.assign(F, v.F); E = v.E ?? null; previa = v.ficha;
  }
  const abrirFiltros = (si) => { F.abierto = si; };
  return { pintar, situar, clic, cambio, entrada, buscar, cargarTodas, recargar, fechas, redibujar, estado, recuperar, abrirFiltros, datos: () => D };
}
