// Análisis de equipos: ganador, total de puntos y hándicap.
import { aciertos, media, necesario, probabilidadAzar, seguidos } from "./calculo.js?v=79cd046f38";
import { dibujarBarras } from "./grafico.js?v=79cd046f38";

export const MERCADOS_EQ = { ganador: "Ganador", total: "Total de puntos", handicap: "Hándicap", amplio: "Hándicap amplio (+15,5)" };
const AMPLIO = 15.5;
const ESCALERA = [-15.5, -10.5, -5.5, 5.5, 10.5, 15.5];
const PERIODOS = ["5", "10", "20", "temp", "ant"];
// Medido en diciembre de 2026, cuando nos separábamos 5 puntos o más de la casa. Ganador NBA: decíamos 55 %, la casa 45 % y pasó el 30 % (23 casos).
// Fútbol: resultado 45, 36 y 25 % (56 casos); goles 49, 39 y 31 % (32); ambos marcan 50, 42 y 38 % (24). En el total de puntos no está claro (60, 50 y 55 %, 33 casos): ahí no se dice.
export const NO_COINCIDEN = "No coincidimos, y entonces suele acertar la casa.";

// Media línea (x,5) más cercana a una estimación.
const mediaLinea = (x) => Math.floor(x) + 0.5;
function normal(z) { // probabilidad acumulada de la normal (Abramowitz-Stegun 7.1.26)
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + Math.sign(z) * erf);
}

export function crearEquipos(ctx) {
  const { datos, esc, n1, n2, pct, pulsado, logo, almacen, diaCorto, deDia, hora, partidoJugado, antesDe, conResultado, lesion, estadoLesion, detalleLesion, pintar, combinada, suben, vuelven, eraSuyo } = ctx;
  const EQ = { id: "eq" }; // las líneas de equipo se guardan con esta clave
  let E = null;            // lo elegido en el partido abierto

  const nombre = (tri) => datos().equipos[tri]?.corto ?? tri;
  const conSigno = (h) => (h > 0 ? `+${n1(h)}` : h < 0 ? `−${n1(-h)}` : "0");

  /* ---------- datos ---------- */
  function partidosDe(tri, p) {
    const todo = datos().equipos_partidos;
    const corte = p && p.estado === "final" ? p.fecha : "9999";
    return { actual: (todo.actual[tri] ?? []).filter((x) => x.fecha < corte), anterior: todo.anterior[tri] ?? [] };
  }
  const recorte = (h, periodo) => periodo === "temp" ? h.actual : periodo === "ant" ? h.anterior
    : [...h.actual, ...h.anterior].slice(0, Number(periodo));
  // La línea de la casa si ya la ha publicado; si no, la nuestra. El hándicap es el del equipo de casa.
  const deEntrada = (p) => ({ total: p.cuotas?.total?.[0] ?? mediaLinea(p.est.total), handicap: p.cuotas?.handicap?.[0] ?? -mediaLinea(p.est.dif) });
  const lineas = (p) => {
    const e = deEntrada(p);
    return { total: almacen.obtener(p, EQ, "total")?.linea ?? e.total, handicap: almacen.obtener(p, EQ, "handicap")?.linea ?? e.handicap };
  };
  const rivalDe = (p, tri) => (p.casa.tri === tri ? p.fuera.tri : p.casa.tri);
  const hDe = (p, tri, hCasa) => (p.casa.tri === tri ? hCasa : -hCasa);
  const resultado = (p, tri) => {
    if (p.estado !== "final") return null;
    const casa = p.casa.tri === tri, a = casa ? p.casa.puntos : p.fuera.puntos, b = casa ? p.fuera.puntos : p.casa.puntos;
    return { dif: a - b, total: a + b };
  };
  // Cada apuesta se reduce a: qué número mirar, qué umbral y hacia qué lado.
  const regla = (mercado, { total, h, lado }) => mercado === "total" ? { de: (x) => x.total, umbral: total, lado }
    : { de: (x) => x.dif, umbral: mercado === "ganador" ? 0 : -h, lado: lado ?? "mas" };

  const probabilidad = (p, mercado, { total, hCasa, lado }) => {
    const m = datos().modelo;
    if (mercado === "total") { const x = normal((p.est.total - total) / m.desv_total); return lado === "mas" ? x : 1 - x; }
    const x = normal((p.est.dif + (mercado === "handicap" ? hCasa : 0)) / m.desv_dif);
    return lado === "casa" ? x : 1 - x;
  };
  const favorito = (p) => {
    const casa = p.est.dif > 0, x = normal(Math.abs(p.est.dif) / datos().modelo.desv_dif);
    return { tri: casa ? p.casa.tri : p.fuera.tri, prob: x };
  };

  // Lo que paga la casa por una apuesta y lo probable que la ve, sin su margen. null si no la ha publicado con esa línea.
  function deCasa(p, mercado, lado, linea = null) {
    const g = p.cuotas?.gana, [suya, a, b] = (mercado === "ganador" ? g && [null, g.casa, g.fuera] : p.cuotas?.[mercado]) ?? [];
    if (!a || !b || suya !== linea) return null;
    const cuota = lado === "casa" || lado === "mas" ? a : b;
    return { cuota, q: 1 / cuota / (1 / a + 1 / b) };
  }

  /* ---------- tendencias ---------- */
  function tendencias(partidos, f) {
    const lista = [];
    let revisadas = 0, azar = 0;
    for (const p of partidos) {
      if (p.estado === "aplazado" || !p.est) continue;
      const l = lineas(p);
      for (const tri of [p.fuera.tri, p.casa.tri]) {
        if (f.sede !== "todas" && (f.sede === "casa") !== (p.casa.tri === tri)) continue;
        const h = partidosDe(tri, p);
        if (h.actual.length < 10) continue;
        const propio = hDe(p, tri, l.handicap);
        const opciones = [
          ["ganador", "mas", {}, "Gana"], ["ganador", "menos", { lado: "menos" }, "Pierde"],
          ["total", "mas", { total: l.total, lado: "mas" }, `Más de ${n1(l.total)} puntos en total`],
          ["total", "menos", { total: l.total, lado: "menos" }, `Menos de ${n1(l.total)} puntos en total`],
          ["handicap", "mas", { h: propio }, `Hándicap ${conSigno(propio)}`],
        ];
        if (propio > 0 && propio < AMPLIO) opciones.push(["amplio", "mas", { h: AMPLIO }, `Hándicap ${conSigno(AMPLIO)}`]);
        for (const [mercado, lado, datosRegla, texto] of opciones) {
          if (f.mercadoEq && f.mercadoEq !== mercado) continue;
          const r = regla(mercado, datosRegla), valores = h.actual.map(r.de);
          const l10 = aciertos(valores.slice(0, 10), r.umbral, r.lado), temp = aciertos(valores, r.umbral, r.lado);
          revisadas += lado === "mas" ? 1 : 0;
          const minimo = Math.ceil((f.rachaMin / 10) * l10.total - 1e-9);
          if (!l10.total) continue;
          if (p.estado !== "final") azar += probabilidadAzar(temp.total, temp.si, l10.total, minimo);
          if (l10.si < minimo) continue;
          const res = resultado(p, tri), real = res && r.de(res);
          const suLado = mercado === "total" ? lado : (p.casa.tri === tri) === (lado === "mas") ? "casa" : "fuera";
          lista.push({ p, tri, mercado, lado, texto, valores, cuota: deCasa(p, mercado, suLado, mercado === "ganador" ? null : l[mercado])?.cuota, umbral: r.umbral, l10, temp, res,
            l5: aciertos(valores.slice(0, 5), r.umbral, r.lado), l20: aciertos(valores.slice(0, 20), r.umbral, r.lado),
            ant: aciertos(h.anterior.map(r.de), r.umbral, r.lado),
            cumplida: !res || real === r.umbral ? null : (r.lado === "mas") === (real > r.umbral),
            rareza: probabilidadAzar(temp.total, temp.si, l10.total, l10.si) });
        }
      }
    }
    const fuerza = (a, b) => a.rareza - b.rareza || b.l10.tasa - a.l10.tasa;
    lista.sort(f.orden === "hora" ? (a, b) => a.p.utc.localeCompare(b.p.utc) || fuerza(a, b)
      : f.orden === "cumplidas" ? (a, b) => (b.cumplida === true) - (a.cumplida === true) || fuerza(a, b) : fuerza);
    const juzgadas = lista.filter((t) => t.cumplida != null);
    return { lista, revisadas, azar, total: lista.filter((t) => !t.res).length,
      juzgadas: { si: juzgadas.filter((t) => t.cumplida).length, total: juzgadas.length, esperadas: juzgadas.reduce((s, t) => s + t.temp.tasa, 0) } };
  }
  const frase = (res) => `${res.dif > 0 ? "ganó" : "perdió"} por ${Math.abs(res.dif)}`;
  function sello(cumplida, res, mercado) {
    if (!res) return "";
    const hizo = mercado === "total" ? `${res.total} puntos en total` : frase(res);
    return cumplida == null ? `<span class="sello">= Justo en la línea: ${hizo}</span>`
      : `<span class="sello ${cumplida ? "bien" : ""}">${cumplida ? "✓ Cumplida" : "✕ Fallada"}: ${hizo}</span>`;
  }
  function fila(t) {
    const tasa = (n, a) => `<div>${pct(a.tasa)}<small>${n}</small></div>`;
    const bien = (v) => (t.lado === "mas" ? v > t.umbral : v < t.umbral);
    const racha = seguidos(t.valores.map(bien)).actual;
    return `<a class="tendencia ${t.cumplida ? "cumplida" : ""}" href="#/partido/${t.p.id}/${t.mercado === "amplio" ? "handicap" : t.mercado}">
      <span class="foto escudo">${logo(t.tri)}</span>
      <div><div class="nombre">${esc(nombre(t.tri))}</div><div><span class="lado ${t.lado}">${t.texto}</span>${t.cuota ? ` <b class="cuota num">${n2(t.cuota)}</b>` : ""}</div>
        <div class="gris peque">${t.p.casa.tri === t.tri ? "vs" : "en"} ${esc(nombre(rivalDe(t.p, t.tri)))} · ${t.p.estado === "final" ? "Final" : hora(t.p.utc)}</div>${sello(t.cumplida, t.res, t.mercado)}</div>
      <div class="racha"><div><b>${t.l10.si} de ${t.l10.total}</b> <span class="gris peque">${t.res ? "partidos anteriores" : "últimos partidos"}</span></div>
        <div class="marcas ${t.lado}" aria-hidden="true">${t.valores.slice(0, 10).reverse().map((v) => `<i class="${bien(v) ? "si" : ""}"></i>`).join("")}</div>
        <div class="gris peque">${racha >= 3 ? `${racha} seguidos` : ""}</div></div>
      <div class="tasas num">${tasa("Últ. 5", t.l5)}${tasa("Últ. 20", t.l20)}${tasa(datos().temporada, t.temp)}${tasa(datos().temporada_anterior, t.ant)}</div></a>`;
  }

  /* ---------- tarjeta de la lista de partidos ---------- */
  function resumenTarjeta(p) {
    if (!p.est) return "";
    const f = favorito(p), res = resultado(p, f.tri);
    if (res) return `<div class="gris peque">${res.dif > 0 ? '<span class="sello bien">✓ Ganó el favorito</span>' : '<span class="sello">✕ Perdió el favorito</span>'} ${esc(nombre(f.tri))}, ${pct(f.prob)}</div>`;
    const casa = deCasa(p, "ganador", f.tri === p.casa.tri ? "casa" : "fuera");
    return `<div class="gris peque">Favorito: ${esc(nombre(f.tri))}, ${pct(f.prob)}${casa ? ` (la casa, ${pct(casa.q)})` : ""} · Total estimado: ${Math.round(p.est.total)}</div>`;
  }

  /* ---------- análisis del partido ---------- */
  function abrir(p, mercado) {
    if (!["ganador", "total", "handicap", "combinada"].includes(mercado)) mercado = "ganador";
    const ladoFavorito = favorito(p).tri === p.casa.tri ? "casa" : "fuera";
    if (E?.p.id !== p.id) E = { periodo: "10", equipo: ladoFavorito, puntos: "mas" };
    E = { ...E, p, mercado, ...lineas(p) };
  }
  const ladoActual = () => (E.mercado === "total" ? E.puntos : E.equipo);
  const reglaDe = (tri) => regla(E.mercado, E.mercado === "total" ? { total: E.total, lado: E.puntos } : { h: hDe(E.p, tri, E.handicap) });
  const titulo = (tri) => E.mercado === "ganador" ? "gana" : E.mercado === "handicap" ? `con ${conSigno(hDe(E.p, tri, E.handicap))}`
    : `${E.puntos === "mas" ? "más" : "menos"} de ${n1(E.total)} puntos`;

  function panelLinea() {
    const { p, mercado } = E, lado = ladoActual(), guardada = almacen.obtener(p, EQ, mercado);
    const suya = p.cuotas?.[mercado]?.[0], casa = deCasa(p, mercado, lado, mercado === "ganador" ? null : E[mercado]);
    const cuota = guardada?.cuotas?.[lado], prob = probabilidad(p, mercado, { total: E.total, hCasa: E.handicap, lado });
    const tri = mercado === "total" ? null : p[lado].tri;
    const lados = mercado === "total" ? [["mas", "Más"], ["menos", "Menos"]] : [["fuera", nombre(p.fuera.tri)], ["casa", nombre(p.casa.tri)]];
    const linea = mercado === "total" ? n1(E.total) : mercado === "handicap" ? conSigno(hDe(p, tri, E.handicap)) : "";
    const res = resultado(p, tri ?? p.casa.tri);
    let cumplida = null;
    if (res) { const r = mercado === "total" ? reglaDe(p.casa.tri) : reglaDe(tri), v = r.de(res); cumplida = v === r.umbral ? null : (r.lado === "mas") === (v > r.umbral); }
    const m = datos().modelo, [bc, bf] = p.est.bajas ?? [0, 0];
    // Lo que las bajas le quitan a cada equipo en la diferencia; ya está dentro de la estimación.
    const quitan = mercado === "total" ? "Ya descuenta las bajas." : bc || bf ? `Ya descuenta las bajas: ${[[p.fuera.tri, bf], [p.casa.tri, bc]].filter(([, x]) => x).map(([t, x]) => `${esc(nombre(t))} −${n1(x)}`).join(", ")} puntos.` : "";
    const nota = mercado === "total" ? `Total estimado: ${Math.round(p.est.total)} puntos, con un error típico de ${Math.round(m.desv_total)}. Es la estimación menos fiable.`
      : `Estimación: ${esc(nombre(favorito(p).tri))} por ${n1(Math.abs(p.est.dif))}, con un error típico de ${Math.round(m.desv_dif)} puntos.`;
    return `<section class="panel linea-panel">
      ${res ? `<p>${sello(cumplida, res, mercado)}</p>` : ""}
      <div class="segmento" role="group" aria-label="Lado">${lados.map(([l, t]) => `<button data-eq-lado="${l}" data-foco="el-${l}" ${pulsado(l === lado)}>${mercado === "total" ? `<span class="lado ${l}">${t}</span>` : esc(t)}</button>`).join("")}</div>
      ${linea ? `<div class="campo">${mercado === "total" ? "Línea" : `Hándicap de ${esc(nombre(tri))}`}<div class="paso"><button data-eq-paso="-1" data-foco="e-" aria-label="Bajar la línea">−</button><input id="eq-linea" data-foco="e-linea" ${mercado === "total" ? 'inputmode="decimal"' : ""} aria-label="Línea" value="${linea}"><button data-eq-paso="1" data-foco="e+" aria-label="Subir la línea">+</button></div></div>
      ${guardada?.linea != null ? `<button class="enlace" data-eq-estimada>Volver a la línea ${suya == null ? "estimada" : "de la casa"}</button>` : `<p class="gris peque">${suya == null ? "Línea estimada por nosotros" : "Línea de DraftKings"}. Cámbiala por la de tu casa.</p>`}` : ""}
      <label class="campo">Cuota<input id="eq-cuota" data-foco="e-cuota" inputmode="decimal" placeholder="Ej.: 1,90" value="${cuota ? n2(cuota) : ""}"></label>
      <p class="veredicto"><b>Estimación: ${pct(prob)}</b> <span class="gris">(cuota justa ${n2(1 / prob)})</span>${casa ? `<br><b>La casa: ${pct(casa.q)}</b> <span class="gris">(paga ${n2(casa.cuota)})</span>${mercado !== "total" && Math.abs(prob - casa.q) >= 0.05 ? `<br>${NO_COINCIDEN}` : ""}` : ""}${cuota ? `<br>Con esa cuota necesitas acertar el ${n1(necesario(cuota) * 100)} % <span class="gris">(valor ${prob * cuota >= 1 ? "+" : "−"}${pct(Math.abs(prob * cuota - 1))})</span>` : ""}<br><span class="gris peque">${nota} ${quitan} ${res ? "Hecha con los datos de antes del partido." : quitan ? "Las dudas cuentan la mitad." : ""}</span></p>
    </section>
    ${mercado === "handicap" ? escalera(tri, lado) : ""}`;
  }

  function escalera(tri, lado) {
    const h = partidosDe(tri, E.p), res = resultado(E.p, tri), propio = hDe(E.p, tri, E.handicap);
    const filas = [...new Set([...ESCALERA, propio])].sort((a, b) => a - b).map((x) => {
      const t = (l) => pct(aciertos(l.map((g) => g.dif), -x, "mas").tasa);
      const prob = probabilidad(E.p, "handicap", { hCasa: lado === "casa" ? x : -x, lado });
      return `<tr class="${res && res.dif > -x ? "cumplida" : ""}"><td><button class="enlace" data-eq-h="${x}" ${pulsado(x === propio)}>${conSigno(x)}</button>${res && res.dif > -x ? " ✓" : ""}</td><td>${t(recorte(h, "10"))}</td><td>${t(h.actual)}</td><td>${t(h.anterior)}</td><td>${pct(prob)}</td></tr>`;
    }).join("");
    return `<section class="panel"><h2>Otros hándicaps de ${esc(nombre(tri))}</h2><p class="gris peque">Veces que lo habría cubierto${res ? "; en verde, lo que se cumplió" : ""}</p>
      <div class="tabla"><table><thead><tr><th>Hándicap</th><th>Últ. 10</th><th>${datos().temporada}</th><th>${datos().temporada_anterior}</th><th>Estim.</th></tr></thead><tbody>${filas}</tbody></table></div></section>`;
  }

  function panelEquipo(tri) {
    const h = partidosDe(tri, E.p), r = reglaDe(tri);
    const nombres = { 5: "Últ. 5", 10: "Últ. 10", 20: "Últ. 20", temp: datos().temporada, ant: datos().temporada_anterior };
    const l = recorte(h, E.periodo);
    return `<section class="panel"><h2 class="con-escudo">${logo(tri)} ${esc(nombre(tri))}: ${titulo(tri)}</h2>
      <div class="periodos" role="group" aria-label="Periodo">${PERIODOS.map((k) => { const a = aciertos(recorte(h, k).map(r.de), r.umbral, r.lado); return `<button data-eq-periodo="${k}" data-foco="ep-${tri}-${k}" ${pulsado(k === E.periodo)}><small>${nombres[k]}</small><b>${pct(a.tasa)}</b><small class="num">${a.si}/${a.total}</small></button>`; }).join("")}</div>
      <div class="resumen"><span>Anota <b>${n1(media(l.map((x) => x.pf)))}</b></span><span>Recibe <b>${n1(media(l.map((x) => x.pc)))}</b></span><span>Total <b>${n1(media(l.map((x) => x.total)))}</b></span></div>
      <div class="grafico" data-grafico="${tri}"></div>
      <div class="leyenda">${E.mercado === "total" ? '<span class="lado">Por encima de la línea</span><span class="lado menos">Por debajo</span>' : `<span class="lado">${E.mercado === "ganador" ? "Ganó" : "Cubrió el hándicap"}</span><span class="lado menos">${E.mercado === "ganador" ? "Perdió" : "No lo cubrió"}</span>`}</div>
      <ul class="contexto">${contexto(tri, h, r)}</ul></section>`;
  }

  function contexto(tri, h, r) {
    const { p } = E, casa = p.casa.tri === tri, items = [];
    const balance = (l) => `${l.filter((x) => x.dif > 0).length}-${l.filter((x) => x.dif < 0).length}`;
    const cuenta = (l) => { const a = aciertos(l.map(r.de), r.umbral, r.lado); return `${a.si} de ${a.total} (${pct(a.tasa)})`; };
    const rachaGana = seguidos(h.actual.map((x) => x.dif > 0)).actual, rachaPierde = seguidos(h.actual.map((x) => x.dif < 0)).actual;
    if (h.actual.length) items.push(["Racha", `${rachaGana ? `${rachaGana} ${rachaGana === 1 ? "victoria" : "victorias seguidas"}` : `${rachaPierde} ${rachaPierde === 1 ? "derrota" : "derrotas seguidas"}`} · balance ${balance(h.actual)}`]);
    const sede = h.actual.filter((x) => Boolean(x.casa) === casa);
    if (sede.length) items.push([casa ? "En casa" : "Fuera de casa", `Balance ${balance(sede)}${E.mercado === "ganador" ? "" : ` · cumple ${cuenta(sede)}`}, diferencia media ${conSignoMedia(media(sede.map((x) => x.dif)))}`]);
    const derrotas = h.actual.filter((x) => x.dif < 0), victorias = h.actual.filter((x) => x.dif > 0);
    if (derrotas.length) items.push(["Cuando pierde", `Por ${n1(media(derrotas.map((x) => -x.dif)))} de media; por más de 15 en ${derrotas.filter((x) => x.dif < -15).length} de ${h.actual.length} partidos`]);
    if (victorias.length) items.push(["Cuando gana", `Por ${n1(media(victorias.map((x) => x.dif)))} de media; por más de 15 en ${victorias.filter((x) => x.dif > 15).length} de ${h.actual.length} partidos`]);
    const d = p[casa ? "casa" : "fuera"].descanso;
    if (d != null) items.push(["Descanso", d <= 0 ? "Juega dos días seguidos" : `${d} ${d === 1 ? "día" : "días"} entre partidos`]);
    return items.map(([t, v]) => `<li><b>${t}</b>${v}</li>`).join("") + `<li><b>${conResultado(p) ? "No jugaron" : "Bajas y dudas"}</b>${bajas(tri, h)}</li>`;
  }
  const conSignoMedia = (x) => (Math.abs(x) < 0.05 ? "0" : conSigno(Math.round(x * 10) / 10));

  function bajas(tri, h) {
    const { p } = E, jugado = conResultado(p);
    const lista = datos().jugadores.filter((j) => j.equipo === tri && eraSuyo(j, p)).map((j) => {
      const l = antesDe(j, p.estado === "final" ? p : null);
      return { j, l, min: media(l.map((x) => x.min)) ?? 0 };
    }).filter(({ j, min }) => min >= 12 && (jugado ? !partidoJugado(j, p) : estadoLesion(j, p))).sort((a, b) => b.min - a.min);
    const otros = vuelven(tri, p).map((x) => `<div>${x}</div>`).join("");
    if (!lista.length) return `${jugado ? "Ninguno de los habituales" : "Ninguna entre los habituales"}${otros && `<div class="bajas">${otros}</div>`}`;
    return `<div class="bajas">${lista.map(({ j, l, min }) => {
      const sin = sinJugador(l, h.actual), suyos = suben(j, p);
      return `<div><a href="#/jugador/${j.id}/pts"><u>${esc(j.nombre)}</u></a>${jugado ? "" : ` ${lesion(j, p)}`}<br><span class="gris peque">${[`${n1(min)} min, ${n1(media(l.map((x) => x.pts)))} pts`, sin && `sin él: ${sin}`, !jugado && detalleLesion(j, p)].filter(Boolean).join(" · ")}${suyos && `<br><b class="por-baja">Suben sin él: ${suyos}</b>`}</span></div>`;
    }).join("")}${otros}<a class="enlace" href="#/bajas/${p.id}">Ver el efecto de estas bajas</a></div>`;
  }
  // Balance del equipo en los partidos que se perdió desde su debut esta temporada.
  function sinJugador(suyos, equipo) {
    const fechas = new Set(suyos.map((x) => x.fecha)), debut = suyos.at(-1)?.fecha;
    const delEquipo = new Set(equipo.map((x) => x.fecha + x.rival));
    if (suyos.some((x) => !delEquipo.has(x.fecha + x.rival))) return ""; // cambió de equipo: no se puede comparar
    const sin = equipo.filter((x) => x.fecha > debut && !fechas.has(x.fecha));
    return sin.length ? `${sin.filter((x) => x.dif > 0).length}-${sin.filter((x) => x.dif < 0).length}` : "";
  }

  function duelos() {
    const { p } = E, h = partidosDe(p.casa.tri, p), r = reglaDe(p.casa.tri);
    const l = [...h.actual, ...h.anterior].filter((x) => x.rival === p.fuera.tri);
    if (!l.length) return `<section class="panel"><h2>Enfrentamientos entre ellos</h2><p class="gris">Ninguno en las dos últimas temporadas.</p></section>`;
    const gana = l.filter((x) => x.dif > 0).length;
    return `<section class="panel"><h2>Enfrentamientos entre ellos</h2><p class="gris peque">Dos temporadas: ${esc(nombre(p.casa.tri))} ${gana}, ${esc(nombre(p.fuera.tri))} ${l.length - gana} · media de ${n1(media(l.map((x) => x.total)))} puntos en total</p>
      <div class="tabla"><table><thead><tr><th>Fecha</th><th>Resultado</th><th>Diferencia</th><th>Total</th></tr></thead><tbody>${l.map((x) => {
        const local = x.casa ? p.casa.tri : p.fuera.tri, visita = x.casa ? p.fuera.tri : p.casa.tri;
        return `<tr><td>${esc(deDia(x.fecha, { day: "numeric", month: "short", year: "2-digit" }))}</td><td>${visita} ${x.casa ? x.pc : x.pf} – ${x.casa ? x.pf : x.pc} ${local}</td><td>${x.dif > 0 ? p.casa.tri : p.fuera.tri} por ${Math.abs(x.dif)}</td><td class="clave">${E.mercado === "total" ? `<span class="lado ${x.total > r.umbral ? "" : "menos"}">${x.total}</span>` : x.total}</td></tr>`;
      }).join("")}</tbody></table></div></section>`;
  }

  function html(p, mercado) {
    if (!p.est) return "";
    abrir(p, mercado);
    const deCombinada = E.mercado === "combinada", m = datos().modelo, rachas = tendencias([p], { sede: "todas", rachaMin: 7, orden: "cumplidas", mercadoEq: "" }), c = rachas.juzgadas;
    return `<section class="bloque" id="analisis"><h2>Análisis de los equipos</h2>
      <div class="segmento mercados-eq" role="group" aria-label="Apuesta">${[["ganador", "Ganador"], ["total", "Total"], ["handicap", "Hándicap"], ["combinada", "Combinada"]].map(([k, t]) => `<button data-eq-mercado="${k}" data-foco="em-${k}" ${pulsado(k === E.mercado)}>${t}</button>`).join("")}</div>
      ${deCombinada ? combinada(p) : `<div class="ficha"><div>${panelEquipo(p.fuera.tri)}${panelEquipo(p.casa.tri)}</div>
        <div class="lado-derecho">${panelLinea()}${duelos()}
        ${m.n >= 50 ? `<p class="gris peque">Esta temporada, sabiendo quién faltaba, la estimación habría acertado el ganador en ${m.ganador} de ${m.n} partidos (${pct(m.ganador / m.n)}). Ir siempre con el de casa: ${pct(m.casa / m.n)}.</p>` : ""}</div></div>`}</section>
      ${rachas.lista.length ? `<section class="bloque"><h2>${c.total ? `Equipos: se cumplieron ${c.si} de ${c.total} rachas` : "Rachas de los equipos"}</h2><div class="lista">${rachas.lista.map(fila).join("")}</div></section>` : ""}`;
  }

  function graficos() {
    for (const caja of document.querySelectorAll("[data-grafico]")) {
      const tri = caja.dataset.grafico, r = reglaDe(tri), esTotal = E.mercado === "total";
      const l = recorte(partidosDe(tri, E.p), E.periodo).slice().reverse();
      if (!l.length) { caja.innerHTML = '<p class="vacio">Sin partidos.</p>'; continue; }
      // En el total se dibuja la distancia a la línea: desde cero todas las barras parecerían iguales.
      dibujarBarras(caja, l.map((x) => ({
        v: esTotal ? x.total - r.umbral : x.dif, cifra: esTotal ? x.total : x.dif > 0 ? `+${x.dif}` : `−${-x.dif}`,
        rival: x.rival, fecha: diaCorto(x.fecha), titulo: `${diaCorto(x.fecha)}, ${x.rival}: ${x.pf}-${x.pc}`,
        globo: `<b>${x.dif > 0 ? "Ganó" : "Perdió"} ${x.pf}-${x.pc}</b><br>${esc(deDia(x.fecha, { day: "numeric", month: "short", year: "numeric" }))} · ${x.casa ? "vs" : "en"} ${x.rival}<br>${x.total} puntos en total`,
      })), esTotal ? 0 : r.umbral, { alto: 230, signo: true, textoLinea: esTotal || E.mercado === "ganador" ? "" : conSigno(r.umbral) });
    }
  }

  /* ---------- interacción ---------- */
  function guardar(cambio) {
    const previo = almacen.obtener(E.p, EQ, E.mercado) ?? {};
    const nuevo = { ...previo, ...cambio };
    const vacio = nuevo.linea == null && !Object.values(nuevo.cuotas ?? {}).some(Boolean);
    almacen.guardar(E.p, EQ, E.mercado, vacio ? null : nuevo);
    pintar();
  }
  const ponerLinea = (x) => { // x llega desde el punto de vista del equipo elegido
    if (E.mercado === "total") guardar({ linea: Math.min(Math.max(x, 100), 400) });
    else { const h = Math.min(Math.max(x, -60), 60); guardar({ linea: E.equipo === "casa" ? h : -h }); }
  };
  const lineaPropia = () => (E.mercado === "total" ? E.total : hDe(E.p, E.p[E.equipo].tri, E.handicap));
  function clic(d) {
    if (d.eqMercado) { history.replaceState(null, "", `#/partido/${E.p.id}/${d.eqMercado}`); pintar(); }
    else if (d.eqLado) { if (E.mercado === "total") E.puntos = d.eqLado; else E.equipo = d.eqLado; pintar(); }
    else if (d.eqPeriodo) { E.periodo = d.eqPeriodo; pintar(); }
    else if (d.eqPaso) ponerLinea(lineaPropia() + Number(d.eqPaso));
    else if (d.eqH) ponerLinea(Number(d.eqH));
    else if ("eqEstimada" in d) guardar({ linea: undefined });
    else return false;
    return true;
  }
  function cambio(t, aNumero) {
    if (t.id === "eq-linea") { const x = aNumero(t.value.replace("−", "-")); if (x == null) pintar(); else ponerLinea(Math.round(x * 2) / 2); return true; }
    if (t.id === "eq-cuota") {
      const x = aNumero(t.value), previo = almacen.obtener(E.p, EQ, E.mercado);
      guardar({ cuotas: { ...previo?.cuotas, [ladoActual()]: x > 1 ? x : undefined } });
      return true;
    }
    return false;
  }
  // Lo elegido en el partido abierto, para conservarlo al recargar.
  const estado = () => E && { p: { id: E.p.id }, periodo: E.periodo, equipo: E.equipo, puntos: E.puntos };
  const recuperar = (previo) => { E = previo ?? null; };
  return { estado, recuperar, html, favorito, graficos, tendencias, fila, resumenTarjeta, clic, cambio };
}
