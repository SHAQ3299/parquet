// Simulador: cada partido por jugar, repetido 10.000 veces con motor.js, y un partido de ejemplo jugada a jugada.
import { azarDe, crearEquipo, enfrentar, jugar, mediaDe, minutosDe, perfil, simular, supera } from "./motor.js?v=79cd046f38";

const VECES = 10000;
const JUEGA = { baja: 0, dudoso: 0, ausente: 0, cuestionable: 0.6, duda: 0.5, probable: 0.95 }; // como en parte_nba.py
// Lo que permite el rival no se cumple entero: cuánto cuenta en los tiros, en las asistencias y en los rebotes. Con pocos partidos, menos: n / (n + 10).
const RIVAL = { tiros: 0.85, ast: 0.5, reb: 0.9 }, CANSADO = 0.04; // los titulares que jugaron ayer están un 4 % menos en pista
// Quien vuelve tras perderse partidos juega menos que antes: un 7 % menos si fueron de 3 a 5, más de un 20 % si fueron más de 10; los suplentes, aún menos.
const alVolver = (perdidos, ultimo) => (perdidos ? 1 - Math.min(0.3, 0.01 + 0.015 * perdidos + (ultimo < 24 ? 0.06 : 0)) : 1);
const OTRO_EQUIPO = 1.5;    // lo que se diferencia de hoy un partido que jugó con otro equipo
const SIGUE = ["pts", "reb", "ast", "tri", "pra"], CORTO = { pts: "Puntos", reb: "Rebotes", ast: "Asist.", tri: "Triples", pra: "P+R+A" };
// Medido con 4.727 líneas de 80 partidos de diciembre de 2026: los casos en que nos separábamos 5 puntos o más de la casa.
const NO_COINCIDEN = "No coinciden, y entonces suele acertar la casa: en 2.209 casos así ya jugados, lo que el simulador daba al 61 % se cumplió el 51 %.";
// Cuándo se sale un jugador de lo suyo: media mínima, cuánto cambia y qué parte de su media es.
const DESTACA = { pts: [8, 2, 0.1], reb: [3, 0.6, 0.1], ast: [2, 0.6, 0.12], tri: [1, 0.3, 0.12], pra: [12, 3, 0.1] };
export const destaca = (m, base, hoy) => { const [minima, cuanto, parte] = DESTACA[m], d = (hoy - base) * (hoy < base ? 4 / 3 : 1); return base >= minima && Math.abs(d) >= cuanto && Math.abs(hoy / base - 1) >= parte ? d / cuanto : 0; };
const TIPOS = { normal: "Lo esperado", cerrado: "Cerrado", paliza: "Paliza", sorpresa: "Sorpresa" };
const media = (l, f) => l.reduce((s, x) => s + f(x), 0) / l.length;
const reloj = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const apellido = (nombre) => nombre.split(" ").slice(1).join(" ") || nombre;
const minutos = (x) => (x.juega < 1 && x.min >= 15 ? Math.min(39, x.previsto / x.juega) : x.previsto); // si sale a jugar
const parteDe = (i) => (i < 4 ? `${i + 1}.º cuarto` : i === 4 ? "Prórroga" : `${i - 3}.ª prórroga`);

export function crearSimulador(ctx) {
  const { datos, esc, n1, n2, pct, pulsado, opcion, logo, foto, lesion, estadoLesion, almacen, estimada, antesDe, sinEmpezar, conResultado, partidoJugado, equiposEn, eraSuyo, hora, diaLocal, MERCADOS, vista } = ctx;
  const A = { id: null, tipo: "normal", jugador: null, mercado: "pts" };
  const hechos = new Map(); // id del partido: { version, equipos, posesiones, r (null mientras juega), avance, ejemplo }

  const nombre = (tri) => datos().equipos[tri]?.corto ?? tri;
  const simulables = (d) => datos().partidos.filter((p) => p.fecha === d && p.est && sinEmpezar(p) && [p.casa, p.fuera].every((e) => datos().equipos_partidos.actual[e.tri]?.length));

  /* ---------- preparar el partido ---------- */
  const jugados = (tri, p) => (datos().equipos_partidos.actual[tri] ?? []).filter((x) => x.fecha < p.fecha); // del más reciente al más antiguo
  function plantilla(p, lado) {
    const tri = p[lado].tri, juegos = jugados(tri, p), ultimos = Math.min(10, juegos.length), orden = new Map(juegos.map((x, i) => [x.fecha + x.rival, i]));
    // De un partido ya jugado se sabe quién salió; los que casi nunca juegan cuentan como si pudieran haberlo hecho.
    const puede = (j, ultimo) => (conResultado(p) ? Number(Boolean(partidoJugado(j, p)) || ultimo < 15) : JUEGA[estadoLesion(j, p)] ?? 1);
    const todos = datos().jugadores.filter((j) => j.equipo === tri && eraSuyo(j, p)).flatMap((j) => {
      const actual = antesDe(j, p), ultimo = actual.length && media(actual.slice(0, 10), (x) => x.min);
      return actual.length ? [{ j, actual, ultimo, puede: puede(j, ultimo), en: actual.map((x) => orden.get(x.fecha + x.rival)) }] : [];
    });
    // Cuánto se diferencia de hoy cada partido del equipo: los habituales que jugaron y hoy no, o al revés, según los minutos que juegan.
    const distinto = juegos.map(() => 0);
    for (const x of todos) {
      const aqui = x.actual.filter((_, i) => x.en[i] != null), min = aqui.length >= 5 ? media(aqui, (y) => y.min) : 0, jugo = new Set(x.en);
      x.suyo = juegos.map((_, i) => (min >= 20 ? Math.abs(jugo.has(i) - x.puede) * min / 48 : 0));
      x.suyo.forEach((d, i) => { distinto[i] += d; });
    }
    const l = todos.filter((x) => x.puede).map(({ j, actual, ultimo, puede, en, suyo }) => {
      const cuanto = en.map((i) => (i == null ? OTRO_EQUIPO : distinto[i] - suyo[i]));
      const perdidos = en[0] ?? 0; // partidos que se ha perdido desde el último que jugó
      let min = minutosDe(actual, cuanto) * alVolver(perdidos, ultimo);
      if (p[lado].descanso === 0) min *= 1 - CANSADO * Math.max(0, Math.min(1, (min - 18) / 14));
      // Quien juega poco no sale todos los días: cuenta según cuántos de los últimos partidos ha jugado.
      const sale = ultimo >= 15 || !ultimos ? 1 : en.filter((i) => i < ultimos).length / ultimos;
      return { j, actual, ultimo, perdidos, min, sale, puede, ...perfil(actual, j.anterior, cuanto) };
    });
    // Con muchas bajas salen también los que casi nunca juegan.
    const faltan = Math.max(0, Math.min(1, (240 - l.reduce((s, x) => s + x.min * x.sale * x.puede, 0)) / 60));
    for (const x of l) x.juega = x.puede * (x.sale + (1 - x.sale) * faltan);
    return l.filter((x) => x.juega).sort((a, b) => b.min * b.juega - a.min * a.juega);
  }
  function preparar(p) {
    const equipos = equiposEn(p), ritmos = Object.values(equipos).map((e) => e.ritmo).filter(Boolean), liga = media(ritmos, (x) => x);
    const posesiones = (equipos[p.casa.tri]?.ritmo ?? liga) + (equipos[p.fuera.tri]?.ritmo ?? liga) - liga;
    const { dif, total } = p.est, equipo = (lado, otro, puntos) => crearEquipo(plantilla(p, lado), puntos, posesiones, segunRival(p, p[lado].tri, p[otro].tri));
    return { version: datos().actualizado, posesiones, ritmoLiga: liga, r: null, avance: 0, ejemplo: null, equipos: enfrentar(equipo("casa", "fuera", (total + dif) / 2), equipo("fuera", "casa", (total - dif) / 2)) };
  }
  // Lo que hace y permite cada equipo: { SAS: { hace: { reb: [por partido] … }, permite } }. La de un partido ya jugado es la de antes de jugarlo: se suma de sus jugadores.
  let antes = {};
  function tabla(p) {
    if (!conResultado(p)) return datos().equipos;
    if (antes.D !== datos()) antes = { D: datos() };
    return antes[p.fecha] ??= (() => {
      const t = {}, de = new Map(Object.entries(datos().equipos_partidos.actual).flatMap(([tri, l]) => l.map((x) => [x.fecha + x.rival, tri])));
      const suma = (tri, que, x) => { const s = ((t[tri] ??= { hace: {}, permite: {} })[que]); for (const [m, v] of Object.entries(x)) (s[m] ??= [0])[0] += v; };
      for (const j of datos().jugadores) for (const x of antesDe(j, p)) {
        const y = { pts: x.pts, reb: x.reb, ast: x.ast, tri: x.tri, t3i: x.tri_int, t2i: x.tc_int - x.tri_int, dos: x.tc - x.tri, can: x.tc };
        suma(de.get(x.fecha + x.rival), "hace", y); suma(x.rival, "permite", y);
      }
      for (const [tri, e] of Object.entries(t)) for (const s of [e.hace, e.permite]) for (const v of Object.values(s)) v[0] /= jugados(tri, p).length;
      return t;
    })();
  }
  const deLiga = (p, que, m) => { const l = Object.values(tabla(p)).flatMap((e) => (e[que]?.[m] ? [e[que][m][0]] : [])); return l.length ? media(l, (x) => x) : null; };
  // Cuánto más (0,05: un 5 %) hace o permite un equipo que la media de la liga. Con pocos partidos cuenta menos; sin el dato, 0.
  function frente(p, tri, que, m) {
    const suyo = tabla(p)[tri]?.[que]?.[m], n = jugados(tri, p).length;
    return suyo ? (suyo[0] / deLiga(p, que, m) - 1) * n / (n + 10) : 0;
  }
  // Lo que se hace contra un equipo en cada partido, y lo normal en la liga.
  const contraEl = (p, tri, m) => { const s = tabla(p)[tri]?.permite?.[m]; return s ? { suyo: s[0], liga: deLiga(p, "permite", m) } : null; };
  function segunRival(p, tri, otro) {
    const hace = tabla(p)[tri]?.hace, liga = deLiga(p, "hace", "reb");
    return { dos: 1 + RIVAL.tiros * frente(p, otro, "permite", "t2i"), tres: 1 + RIVAL.tiros * frente(p, otro, "permite", "t3i"), asisten: 1 + RIVAL.ast * frente(p, otro, "permite", "ast"), asistidas: hace?.can && hace.ast[0] / hace.can[0],
      rebotes: liga ? liga * (1 + RIVAL.reb * (frente(p, tri, "hace", "reb") + frente(p, otro, "permite", "reb"))) : undefined };
  }
  // Lo que se espera de cada uno si sale a jugar, sin jugar el partido: { id: { x, lado, v: { min, pts, reb, ast, tri, pra } } }. Vacío si no se puede calcular.
  let previstos = {};
  function esperados(p) {
    if (previstos.D !== datos()) previstos = { D: datos(), de: {} };
    return previstos.de[p.id] ??= new Map(!p.est || ![p.casa, p.fuera].every((e) => jugados(e.tri, p).length) ? [] : preparar(p).equipos.flatMap((e, lado) => e.l.filter((x) => x.previsto).map((x) => {
      const k = minutos(x) / x.previsto, { pts, reb, ast, tri, pra } = x.espera;
      return [x.j.id, { x, lado, v: { min: minutos(x), pts: pts * k, reb: reb * k, ast: ast * k, tri: tri * k, pra: pra * k } }];
    })));
  }
  function espera(j, p, m) {
    const v = p && esperados(p).get(j.id)?.v;
    return v ? v[m] ?? (MERCADOS[m].campos?.every((c) => c in v) ? MERCADOS[m].campos.reduce((s, c) => s + v[c], 0) : null) : null;
  }
  // Cómo se espera el partido: posesiones y puntos, con lo normal en la liga hasta ese día.
  function comoSera(p) {
    const { posesiones, ritmoLiga } = preparar(p), l = Object.values(datos().equipos_partidos.actual).flatMap((x) => x.filter((y) => y.fecha < p.fecha));
    return { ritmo: posesiones / ritmoLiga - 1, total: p.est.total, normal: media(l, (x) => x.pf + x.pc) };
  }
  function lanzar(p) {
    const h = preparar(p);
    hechos.set(p.id, h);
    // La semilla sale del partido: los números no cambian cada vez que se abre.
    simular(...h.equipos, h.posesiones, VECES, Number(p.id) || 1, (x) => { h.avance = x; const b = vista.querySelector("[data-avance]"); if (b && A.id === p.id) b.textContent = pct(x); })
      .then((r) => { h.r = r; if (A.id === p.id && location.hash.startsWith("#/simulador")) ctx.repintar(); });
    return h;
  }

  /* ---------- a quién se sigue ---------- */
  const lineaDe = (p, j, m) => {
    const casa = p.cuotas?.jug?.[j.id]?.[m];
    const linea = almacen.obtener(p, j, m)?.linea ?? casa?.[0] ?? estimada(j, m, antesDe(j, p));
    return { linea, cuotas: casa && casa[0] === linea ? casa : null };
  };
  function buscarJugador(h) {
    for (const lado of [0, 1]) { const i = h.equipos[lado].l.findIndex((x) => x.j.id === A.jugador); if (i >= 0) return { lado, i, x: h.equipos[lado].l[i] }; }
    return null;
  }

  /* ---------- un partido de ejemplo ---------- */
  function ejemplo(h) {
    const esperado = h.r.puntos[0] - h.r.puntos[1], total = h.r.puntos[0] + h.r.puntos[1];
    const vale = {
      normal: (a, b) => Math.abs(a - b - esperado) <= 5 && Math.abs(a + b - total) <= 10,
      cerrado: (a, b) => Math.abs(a - b) <= 6, paliza: (a, b) => Math.abs(a - b) >= 16, sorpresa: (a, b) => (a - b) * esperado < 0,
    }[A.tipo];
    for (let v = 0; v < 5000; v++) {
      const semilla = Math.floor(Math.random() * 2 ** 32), [a, b] = jugar(...h.equipos, h.posesiones, azarDe(semilla)).puntos;
      if (!vale(a, b)) continue;
      const jugadas = [];
      return { ...jugar(...h.equipos, h.posesiones, azarDe(semilla), (x) => jugadas.push(x)), jugadas, tipo: A.tipo };
    }
    return null;
  }

  /* ---------- pantalla ---------- */
  function reparto(p, r) {
    const cubos = [0, 0, 0, 0, 0];
    for (const [d, n] of r.margen) cubos[d <= -16 ? 0 : d <= -7 ? 1 : d <= 6 ? 2 : d <= 15 ? 3 : 4] += n / r.veces;
    const [f, c] = [esc(nombre(p.fuera.tri)), esc(nombre(p.casa.tri))];
    const textos = [`${f} por 16 o más`, `${f} por 7 a 15`, "Cerrado: por 6 o menos", `${c} por 7 a 15`, `${c} por 16 o más`];
    return `<div class="reparto" aria-hidden="true">${cubos.map((x, i) => (x ? `<i class="r${i}" style="flex-grow:${x}">${x >= 0.1 ? pct(x) : ""}</i>` : "")).join("")}</div>
      <ul class="reparto-lista">${cubos.map((x, i) => `<li><i class="r${i}"></i><span>${textos[i]}</span><b class="num">${pct(x)}</b></li>`).join("")}</ul>
      <p class="gris peque">Con prórroga: ${pct(r.prorroga / r.veces)} de las veces.</p>`;
  }
  function histograma(p, r) {
    const W = Math.max(270, vista.querySelector("[data-histo]").clientWidth), H = W < 480 ? 210 : 270, abajo = 40, arriba = 8, PASO = 3, LADO = 15;
    const cubos = Array.from({ length: 2 * LADO + 1 }, () => 0); // de 3 en 3; las puntas recogen el resto. No hay empates: el del medio es ±1
    for (const [d, n] of r.margen) cubos[Math.max(0, Math.min(2 * LADO, Math.round(d / PASO) + LADO))] += n;
    const max = Math.max(...cubos), hueco = W / cubos.length, y = (n) => (H - abajo - arriba) * n / max;
    const barras = cubos.map((n, i) => {
      const alto = Math.max(y(n), n ? 1 : 0), x = i * hueco + 1, w = hueco - 2, m = (i - LADO) * PASO, gana = i < LADO ? p.fuera.tri : p.casa.tri;
      const radio = Math.min(4, alto), t = i === LADO ? "Gana cualquiera por 1" : i === 0 || i === 2 * LADO ? `${nombre(gana)} por ${LADO * PASO - 1} o más` : `${nombre(gana)} por ${Math.abs(m) - 1} a ${Math.abs(m) + 1}`;
      return `<g tabindex="0" role="img" aria-label="${esc(t)}: ${n1(n / r.veces * 100)} %" data-globo="${esc(t)}: ${n1(n / r.veces * 100)} %"><rect class="zona" x="${i * hueco}" y="0" width="${hueco}" height="${H - abajo}"/>
        <path class="${i < LADO ? "f" : i > LADO ? "c" : "medio"}" d="M${x} ${H - abajo}v${-(alto - radio)}q0 ${-radio} ${radio} ${-radio}h${w - 2 * radio}q${radio} 0 ${radio} ${radio}v${alto - radio}z"/></g>`;
    }).join("");
    const marcas = [0, 5, 10, 15, 20, 25, 30].map((i) => `<text x="${i * hueco + hueco / 2}" y="${H - abajo + 17}" text-anchor="${i === 0 ? "start" : i === 30 ? "end" : "middle"}"${i === 0 ? ` dx="${-hueco / 2}"` : i === 30 ? ` dx="${hueco / 2}"` : ""}>${i === LADO ? "0" : `${Math.abs(i - LADO) * PASO}${i % 30 ? "" : "+"}`}</text>`).join("");
    return `<div class="grafico histo"><svg viewBox="0 0 ${W} ${H}" style="max-width:${W}px" role="group" aria-label="Por cuánto acaba">${barras}<line class="base" x1="0" x2="${W}" y1="${H - abajo}" y2="${H - abajo}"/>${marcas}
      <text x="0" y="${H - 5}">← gana ${esc(nombre(p.fuera.tri))}</text><text x="${W}" y="${H - 5}" text-anchor="end">gana ${esc(nombre(p.casa.tri))} →</text></svg><div class="globo" hidden></div></div>`;
  }
  function seguido(p, h) {
    const s = buscarJugador(h);
    if (!s) return "";
    const { j } = s.x, { linea, cuotas } = lineaDe(p, j, A.mercado), x = h.r.jugadores[s.lado][s.i], q = supera(x.cuenta[A.mercado], linea);
    if (q == null) return "";
    const nom = MERCADOS[A.mercado].nombre.toLowerCase(), casa = cuotas && 1 / cuotas[1] / (1 / cuotas[1] + 1 / cuotas[2]);
    return `<div class="sigue">${foto(j)}<div><p><b>${esc(j.nombre)}</b> ${lesion(j, p)}</p>
      <p>Pasa de ${n1(linea)} ${esc(nom)} en el <b>${pct(q)}</b> de los partidos. De media hace ${n1(mediaDe(x.cuenta[A.mercado]))}; en la temporada, ${n1(media(s.x.actual, (y) => MERCADOS[A.mercado].campos.reduce((t, c) => t + y[c], 0)))}.</p>
      ${casa ? `<p>La casa le da un <b>${pct(casa)}</b> <span class="gris">(paga ${n2(cuotas[1])} al Más y ${n2(cuotas[2])} al Menos)</span>.</p>${Math.abs(q - casa) >= 0.05 ? `<p class="gris peque">${NO_COINCIDEN}</p>` : ""}` : `<p class="gris peque">${almacen.obtener(p, j, A.mercado) ? "Es la línea que has puesto tú." : "Línea estimada: la casa aún no ha publicado la suya."}</p>`}</div></div>`;
  }
  function tablaMedias(p, h, lado) {
    const l = h.equipos[lado].l, r = h.r.jugadores[lado], tri = p[lado ? "fuera" : "casa"].tri;
    const filas = l.map((x, i) => ({ x, r: r[i] })).filter(({ x, r }) => r.juega && x.previsto >= 8).sort((a, b) => b.x.previsto - a.x.previsto);
    // En color, lo que se sale bastante de su media de la temporada: los mismos que en «Jugadores a seguir».
    const celda = (x, r, m, clase = "") => {
      const d = x.actual.length >= 10 && x.ultimo >= 15 ? destaca(m, media(x.actual, (y) => y[m]), esperados(p).get(x.j.id)?.v[m] ?? 0) : 0;
      return `<td class="${clase}${d > 0 ? " sube" : d < 0 ? " baja" : ""}">${n1(mediaDe(r.cuenta[m]))}</td>`;
    };
    return `<section class="panel"><div class="equipo">${logo(tri)}<h2 style="margin:0">${esc(nombre(tri))}</h2><span></span></div>
      <div class="tabla"><table><thead><tr><th>Media simulada</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>3PT</th></tr></thead><tbody>
      ${filas.map(({ x, r }) => `<tr><td><a href="#/jugador/${x.j.id}/pts">${esc(x.j.nombre)}</a> ${lesion(x.j, p)}</td><td>${Math.round(minutos(x))}</td>${celda(x, r, "pts", "clave")}${celda(x, r, "reb")}${celda(x, r, "ast")}${celda(x, r, "tri")}</tr>`).join("")}
      </tbody></table></div></section>`;
  }
  function partidoDeEjemplo(p, h) {
    const e = h.ejemplo;
    if (!e) return "";
    if (e === "ninguno") return `<p class="vacio">En 5.000 intentos no ha salido ninguno así.</p>`;
    const tri = [p.casa.tri, p.fuera.tri], s = buscarJugador(h), quien = (lado, i) => h.equipos[lado].l[i].j;
    const mio = (lado, i) => s && s.lado === lado && s.i === i;
    let cumplio = "";
    if (s) {
      const n = e.jugadores[s.lado][s.i], { linea } = lineaDe(p, s.x.j, A.mercado), hizo = A.mercado === "pra" ? n[0] + n[1] + n[2] : n[["pts", "reb", "ast", "tri"].indexOf(A.mercado)], nom = MERCADOS[A.mercado].nombre.toLowerCase();
      cumplio = `<div class="sigue">${foto(s.x.j)}<div><p><b>${esc(s.x.j.nombre)}</b> <span class="sello ${n[5] && hizo > linea ? "bien" : ""}">${!n[5] ? "No jugó" : hizo > linea ? "✓ Más" : hizo === linea ? "Justo la línea" : "Menos"}</span></p>
        ${n[5] ? `<p>${hizo} ${esc(nom)} (línea ${n1(linea)}). Jugó ${Math.round(n[5])} min; se esperaban ${Math.round(minutos(s.x))}.</p>` : `<p class="gris">En este partido se quedó fuera por sus molestias o por decisión del entrenador.</p>`}</div></div>`;
    }
    const filas = (lado) => h.equipos[lado].l.map((x, i) => ({ x, i, n: e.jugadores[lado][i] })).filter(({ n }) => n[5] >= 1).sort((a, b) => b.n[5] - a.n[5])
      .map(({ x, i, n }) => `<tr class="${mio(lado, i) ? "mio" : ""}"><td>${esc(x.j.nombre)}</td><td>${Math.round(n[5])}</td><td class="clave">${n[0]}</td><td>${n[1]}</td><td>${n[2]}</td><td>${n[3]}</td><td>${n[4]}</td></tr>`).join("");
    const frase = (x) => {
      const a = `<b>${esc(apellido(quien(x.lado, x.i).nombre))}</b>`;
      if (x.tipo === "perdida") return `${a} pierde el balón${x.roba >= 0 ? ` · roba ${esc(apellido(quien(1 - x.lado, x.roba).nombre))}` : ""}`;
      if (x.tipo === "libres") return `${a} mete ${x.van === 1 ? "un tiro libre" : "dos tiros libres"}`;
      return `${a} ${x.tipo === "triple" ? "mete un triple" : "anota de dos"}${x.asiste >= 0 ? ` · asiste ${esc(apellido(quien(x.lado, x.asiste).nombre))}` : ""}`;
    };
    const suya = (x) => mio(x.lado, x.i) || (x.asiste >= 0 && mio(x.lado, x.asiste)) || (x.roba >= 0 && mio(1 - x.lado, x.roba));
    const partes = e.cuartos[0].length;
    return `<div class="tabla cuartos"><table><thead><tr><th>Partido de ejemplo</th>${e.cuartos[0].map((_, i) => `<th>${i < 4 ? i + 1 : "PR"}</th>`).join("")}<th>Final</th></tr></thead><tbody>
        ${[1, 0].map((l) => `<tr><td><span class="con-escudo">${logo(tri[l])}${esc(nombre(tri[l]))}</span></td>${e.cuartos[l].map((x) => `<td>${x}</td>`).join("")}<td class="clave">${e.puntos[l]}</td></tr>`).join("")}</tbody></table></div>
      ${cumplio}
      <div class="duo">${[1, 0].map((l) => `<div class="tabla"><table><thead><tr><th>${esc(nombre(tri[l]))}</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>3PT</th><th title="Faltas">FAL</th></tr></thead><tbody>${filas(l)}</tbody></table></div>`).join("")}</div>
      <div class="jugadas"><h3>Jugada a jugada</h3>${Array.from({ length: partes }, (_, k) => `<details ${k === partes - 1 ? "open" : ""}><summary>${parteDe(k)}</summary><ol>${e.jugadas.filter((x) => x.parte === k).map((x) =>
        `<li class="${suya(x) ? "mio" : ""}"><span class="num gris">${reloj(x.reloj)}</span>${logo(tri[x.lado])}<span>${frase(x)}</span><span class="num">${x.tipo === "perdida" ? "" : `${x.fuera}-${x.casa}`}</span></li>`).join("")}</ol></details>`).join("")}</div>`;
  }

  // El partido que se ve es siempre el de la dirección (#/simulador/id). Sin él, el primero del día elegido.
  function pintar(ruta) {
    const pedido = ruta && datos().partidos.find((x) => x.id === ruta);
    if (ruta && !pedido) return ctx.noEncontrado();
    if (pedido) ctx.ponerDia(pedido.fecha);
    const lista = simulables(ctx.dia()), p = pedido ? lista.find((x) => x === pedido) : lista[0];
    const cabeza = `<button class="volver" data-volver="#/partidos">‹ Volver</button>
      <div class="cabecera portada"><h1>Simulador</h1><p class="gris peque">Cada partido, jugado ${VECES.toLocaleString("es-ES")} veces con sus bajas y sus minutos.</p></div>${ctx.dias()}`;
    A.id = p?.id;
    const tira = !lista.length ? "" : `<div class="tira" role="group" aria-label="Partido">${lista.map((x) => `<button class="pildora" data-sim="partido" data-valor="${x.id}" data-foco="sim-${x.id}" ${pulsado(x === p)}>${esc(x.fuera.tri)} en ${esc(x.casa.tri)}<small>${esc(diaLocal(x.utc))}, ${hora(x.utc)}</small></button>`).join("")}</div>`;
    if (!p) { vista.innerHTML = `${cabeza}${tira}<p class="vacio">${pedido && !sinEmpezar(pedido) && lista.length ? "Ese partido ya ha empezado. Elige otro." : "Este día no quedan partidos por jugar que se puedan simular."}</p>`; return; }
    if (!ruta) history.replaceState(null, "", `#/simulador/${p.id}`);
    let h = hechos.get(p.id);
    if (h?.version !== datos().actualizado) h = lanzar(p);
    if (!h.r) { vista.innerHTML = `${cabeza}${tira}<p class="vacio" role="status">Jugando el partido… <b data-avance>${pct(h.avance)}</b></p>`; return; }
    const r = h.r, gana = r.gana / r.veces, c = p.cuotas, segunCasa = c?.gana?.casa && c.gana.fuera && 1 / c.gana.casa / (1 / c.gana.casa + 1 / c.gana.fuera);
    if (!buscarJugador(h)) { // de entrada, el que más puntos hace
      const todos = [0, 1].flatMap((l) => h.equipos[l].l.map((x, i) => [x.j.id, x.previsto >= 8 ? mediaDe(r.jugadores[l][i].cuenta.pts) : 0]));
      A.jugador = todos.sort((a, b) => b[1] - a[1])[0][0];
    }
    const equipo = (lado, i, q) => `<div>${logo(p[lado].tri)}<span>${esc(nombre(p[lado].tri))}</span><b class="num">${n1(r.puntos[i])}</b><small>gana el ${pct(q)}</small></div>`;
    const elegibles = (l) => h.equipos[l].l.filter((x) => x.previsto >= 8 || x.j.id === A.jugador).map((x) => opcion(x.j.id, x.j.nombre, A.jugador)).join("");
    vista.innerHTML = `${cabeza}${tira}
      <div class="simulador">
        <section class="panel"><div class="marcador-sim">${equipo("fuera", 1, 1 - gana)}${equipo("casa", 0, gana)}</div>
          <p class="gris peque centro">${segunCasa ? `La casa: ${esc(nombre(p.fuera.tri))} a ${n2(c.gana.fuera)} (${pct(1 - segunCasa)}), ${esc(nombre(p.casa.tri))} a ${n2(c.gana.casa)} (${pct(segunCasa)})${c.total?.[0] ? ` · total ${n1(c.total[0])}, aquí ${n1(r.puntos[0] + r.puntos[1])}` : ""}` : "La casa aún no ha publicado cuotas."}</p>
          ${reparto(p, r)}</section>
        <section class="panel"><h2>Por cuánto acaba</h2><div data-histo></div><p class="gris peque">Diferencia de puntos al final. Toca una barra para ver su porcentaje.</p></section>
      </div>
      <section class="panel juega"><h2>Juega el partido</h2>
        <div class="juega-opciones">
          <label class="campo"><span>A quién sigues</span><select data-sim-campo="jugador" data-foco="sim-jugador"><optgroup label="${esc(nombre(p.fuera.tri))}">${elegibles(1)}</optgroup><optgroup label="${esc(nombre(p.casa.tri))}">${elegibles(0)}</optgroup></select></label>
          <div class="campo"><span>Qué le miras</span><div class="segmento" role="group" aria-label="Qué le miras">${SIGUE.map((m) => `<button data-sim="mercado" data-valor="${m}" data-foco="sim-${m}" ${pulsado(m === A.mercado)}>${CORTO[m]}</button>`).join("")}</div></div>
        </div>
        ${seguido(p, h)}
        <div class="juega-opciones">
          <div class="campo"><span>Cómo quieres el partido</span><div class="segmento" role="group" aria-label="Cómo quieres el partido">${Object.entries(TIPOS).map(([k, t]) => `<button data-sim="tipo" data-valor="${k}" data-foco="sim-${k}" ${pulsado(k === A.tipo)}>${t}</button>`).join("")}</div></div>
          <button class="boton jugar" data-sim="jugar" data-foco="sim-jugar">${h.ejemplo ? "Jugar otro" : "Jugar el partido"}</button>
        </div>
        ${partidoDeEjemplo(p, h)}
      </section>
      <p class="gris peque leyenda-sim"><b class="sube">▴</b> esperamos bastante más que su media de la temporada; <b class="baja">▾</b>, bastante menos.</p>
      <div class="duo">${tablaMedias(p, h, 1)}${tablaMedias(p, h, 0)}</div>
      <p class="gris peque nota-sim">Cuenta los minutos y los últimos partidos de cada uno, quién falta, quién vuelve tras una lesión y lo que permite cada rival. Comprobado con 608 partidos ya jugados: lo que da al 75 % pasa el 75 % de las veces. Aun así, la casa sigue acertando un poco más.</p>`;
    vista.querySelector("[data-histo]").innerHTML = histograma(p, r);
    const caja = vista.querySelector(".histo"), globo = caja.querySelector(".globo");
    const ver = (e) => {
      const g = e.target.closest("[data-globo]");
      if (!g) { globo.hidden = true; return; }
      globo.textContent = g.dataset.globo; globo.hidden = false;
      const a = caja.getBoundingClientRect(), b = g.getBoundingClientRect(), mitad = globo.offsetWidth / 2;
      globo.style.left = `${Math.max(mitad, Math.min(a.width - mitad, b.left - a.left + b.width / 2))}px`;
    };
    for (const s of ["pointerover", "click", "focusin"]) caja.addEventListener(s, ver);
    for (const s of ["pointerleave", "focusout"]) caja.addEventListener(s, () => { globo.hidden = true; });
  }

  function clic(d) {
    if (!d.sim) return false;
    if (d.sim === "partido") history.replaceState(null, "", `#/simulador/${d.valor}`);
    else if (d.sim === "jugar") { const h = hechos.get(A.id); h.ejemplo = ejemplo(h) ?? "ninguno"; }
    else A[d.sim] = d.valor;
    return true;
  }
  function cambio(t) {
    if (!t.dataset.simCampo) return false;
    A.jugador = Number(t.value);
    return true;
  }
  return { pintar, clic, cambio, preparar, esperados, espera, frente, contraEl, comoSera };
}
