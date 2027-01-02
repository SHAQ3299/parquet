// Tres páginas, de un partido o de todos los del día. «Jugadores a seguir»: quién se espera que haga más (o menos) de lo suyo y por qué. «En racha»: quién viene haciendo mucho más en sus últimos partidos, y si puede seguir.
// «Triples»: quién puede meter 1, 2, 3 o 4, y quién viene haciéndolo.
// Los números son los del simulador.
import { MERCADOS, media, valor } from "./calculo.js?v=79cd046f38";
import { destaca } from "./simulador.js?v=79cd046f38";

// Medido con partidos ya jugados de dos temporadas, sabiendo solo lo de antes de cada uno: % que pasó de su media (o que no llegó), con el de un día normal.
const ACERTO = { mas: [61, 47], menos: [66, 53] };
// En racha: media de sus 5 últimos muy por encima de lo que se mueve normalmente (CALOR), pasando de su media en 4 al menos. Con 608 partidos: si además se esperaba un 5 % más de lo suyo,
// el 62 % volvió a pasar de su media y el 31 % repitió lo de esos 5; si no, el 50 %. Un día cualquiera, el 46 %. La que viene de jugar más minutos dura; la que viene con los de siempre, casi nada.
const CALOR = 1.25, ACOMPANA = 1.05, SIGUIO = { si: 62, repite: 31, no: 50, normal: 46 }, MINIMO = { pts: 8, reb: 3, ast: 2 };
const NOMBRE = { pts: "puntos", reb: "rebotes", ast: "asistencias", tri: "triples", pra: "P+R+A" };
// Lo que un equipo permite de más o de menos que los demás, y desde cuánto se dice. En triples cuentan los tirados: que entren es casi suerte.
const PERMITE = { pts: [0.02, "puntos", "os"], dos: [0.03, "canastas de dos", "as"], t3i: [0.03, "tiros de tres", "os"], reb: [0.03, "rebotes", "os"], ast: [0.03, "asistencias", "as"] };
const AL_LADO = { pts: "anotadores", reb: "reboteadores", ast: "pasadores", tri: "tiradores", pra: "competencia" };
const TOPE = 8; // los que se ven de cada lista con todos los partidos del día
// Triples: desde qué probabilidad se enseña a quien no viene en racha, según a cuántos tenga que llegar.
// Venir en racha (haberlo hecho en 4 de los 5 últimos) no añade nada a la probabilidad: con 2 o más, dábamos el 64 % y lo hizo el 66 % (1.926 casos); con 3 o más, 52 y 55 % (504).
const DESDE = { 1: 0.6, 2: 0.4, 3: 0.25, 4: 0.15 };

// Probabilidad de meter n triples o más cuando se esperan mu. Comprobada con 22.000 partidos de jugadores: lo que da al 45 % pasa el 45 %.
export function llega(mu, n) {
  const r = 10, p = r / (r + mu);
  let q = p ** r, s = 0;
  for (let k = 0; k < n; k++) { s += q; q *= ((k + r) / (k + 1)) * (1 - p); }
  return 1 - s;
}

export function crearSeguir({ datos, esc, n1, n2, pct, pulsado, foto, lesion, conResultado, partidoJugado, contra, cuando, deCasa, sim, bajas, vista, dia, ponerDia, dias, noEncontrado }) {
  const A = { todos: false, nivel: 2 };
  let memo = {};
  const lista = (l) => new Intl.ListFormat("es").format(l), corto = (tri) => esc(datos().equipos[tri]?.corto ?? tri);
  const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);

  /* ---------- a quién ---------- */
  // Los que juegan de verdad (15 minutos o más en sus últimos partidos) y llevan 10 partidos: con menos, su media no dice nada.
  const fijos = (p) => [...sim.esperados(p).values()].filter(({ x }) => x.actual.length >= 10 && x.ultimo >= 15 && (!conResultado(p) || partidoJugado(x.j, p)));
  function estudio(p) {
    if (memo.D !== datos()) memo = { D: datos(), de: {} };
    return memo.de[p.id] ??= (() => {
      const mas = [], menos = [], tiran = [], siguen = [], enfrian = [];
      for (const { x, lado, v } of fijos(p)) {
        const base = {}, fuerza = {};
        for (const m in NOMBRE) { base[m] = media(x.actual.map((y) => valor(y, m))); fuerza[m] = destaca(m, base[m], v[m]); }
        for (const [l, signo] of [[mas, 1], [menos, -1]]) {
          const cuales = Object.keys(NOMBRE).filter((m) => fuerza[m] * signo > 0).sort((a, b) => (a === "pra") - (b === "pra") || Math.abs(fuerza[b]) - Math.abs(fuerza[a]));
          if (cuales.length) l.push({ j: x.j, x, lado, v, base, m: cuales[0], otras: cuales.slice(1), sube: signo > 0, fuerza: Math.max(...cuales.map((m) => Math.abs(fuerza[m]))) });
        }
        tiran.push({ j: x.j, x, lado, v, base, t: x.actual.map((y) => y.tri) });
        const calor = Object.keys(MINIMO).map((m) => [m, base[m] >= MINIMO[m] ? caliente(x, m, base[m]) : 0]).filter(([, z]) => z).sort((a, b) => b[1] - a[1]);
        if (calor.length) (v[calor[0][0]] >= base[calor[0][0]] * ACOMPANA ? siguen : enfrian).push({ j: x.j, x, lado, v, base, m: calor[0][0], otras: calor.slice(1).map(([m]) => m), calor: Object.fromEntries(calor), fuerza: calor[0][1] });
      }
      for (const l of [mas, menos, siguen, enfrian]) l.sort((a, b) => b.fuerza - a.fuerza);
      return { mas, menos, siguen, enfrian, tiran };
    })();
  }
  // Cuánto se salen de lo normal sus 5 últimos partidos en algo; 0 si no viene en racha o si lleva 3 partidos o más sin jugar.
  function caliente(x, m, base) {
    const l = x.actual.map((y) => valor(y, m)), cinco = l.slice(0, 5), z = (media(cinco) - base) / (Math.sqrt(media(l.map((y) => (y - base) ** 2)) / 5) || 1);
    return z >= CALOR && x.perdidos < 3 && cinco.filter((y) => y > base).length >= 4 ? z : 0;
  }
  // Para las combinadas: cuánto viene en racha cada uno en cada cosa, y delante los que tienen el partido a favor.
  const calor = (p) => new Map([...estudio(p).siguen, ...estudio(p).enfrian].flatMap((s) => Object.entries(s.calor).map(([m, z]) => [`${s.j.id}|${m}`, z + (s.v[m] >= s.base[m] * ACOMPANA ? 10 : 0)])));
  // Triples: los que han llegado a ese número en 4 de sus 5 últimos partidos (sin 3 o más perdidos desde entonces) y los demás que tienen opciones.
  const veces = (l, n) => l.filter((y) => y >= n).length, vieneDe = (s) => veces(s.t.slice(0, 5), A.nivel) >= 4 && s.x.perdidos < 3;
  const deTriples = (p, racha) => estudio(p).tiran.map((s) => ({ ...s, fuerza: llega(s.v.tri, A.nivel) })).filter((s) => (racha ? vieneDe(s) : !vieneDe(s) && s.fuerza >= DESDE[A.nivel]));

  /* ---------- por qué ---------- */
  function rival(p, x, lado, m, sube) {
    const otro = p[lado ? "casa" : "fuera"].tri, dedos = x.actual.reduce((s, y) => s + 2 * (y.tc - y.tri), 0) / Math.max(1, x.actual.reduce((s, y) => s + y.pts, 0));
    const mira = { pts: [dedos >= 0.55 ? "dos" : dedos <= 0.4 ? "t3i" : "pts", "pts"], reb: ["reb"], ast: ["ast"], tri: ["t3i"], pra: ["pts", "reb", "ast"] }[m];
    const k = mira.find((z) => sim.frente(p, otro, "permite", z) * (sube ? 1 : -1) >= PERMITE[z][0]);
    return k && `${corto(otro)} ${conResultado(p) ? "permitía" : "permite"} ${sube ? "much" : "poc"}${PERMITE[k][2]} ${PERMITE[k][1]}`;
  }
  function motivos(p, { j, x, lado, v, base, m, sube }) {
    const ya = conResultado(p), r = [], min = media(x.actual.map((y) => y.min));
    const e = sube && bajas.efecto(j, p, m), w = !sube && bajas.regreso(j, p, m), h = sube && bajas.hueco(j, p, m), faltan = (l) => `${l.length > 1 ? (ya ? "faltaron" : "faltan") : ya ? "faltó" : "falta"} ${esc(lista(l.map(bajas.apellido)))}`;
    if (e && bajas.importa(e, m)) r.push(faltan([e.a]));
    else if (h) r.push(`${faltan(h.quienes)} (${n1(h.suma)} ${NOMBRE[m]}${h.quienes.length > 1 ? " entre los dos" : ""})`);
    if (w) r.push(`${ya ? "volvió" : "vuelve"} ${esc(bajas.apellido(w.a))}`);
    if (!sube && x.perdidos >= 2) r.push(`${ya ? "volvía" : "vuelve"} tras ${x.perdidos} partidos fuera`);
    const suRival = rival(p, x, lado, m, sube);
    if (suRival) r.push(suRival);
    if (Math.abs(v.min - min) >= 2.5 && v.min > min === sube) r.push(`${sube ? "más" : "menos"} minutos, unos ${Math.round(v.min)} (de media, ${Math.round(min)})`);
    if (!sube && p[lado ? "fuera" : "casa"].descanso === 0) r.push(ya ? "jugó el día antes" : "juega dos días seguidos");
    const c = !sube && !w && r.length < 2 && bajas.conOtro(j, p, m);
    if (c) r.push(`con ${esc(bajas.apellido(c.a))} hace ${n1(c.con)}; sin él, ${n1(c.sin)}`);
    if (!r.length) {
      // Motivos menos claros: lo que se espera de su equipo, el acierto en triples (el que se sale de lo normal vuelve a su sitio) y sus últimos partidos.
      const suma = (c) => x.actual.reduce((s, y) => s + y[c], 0), acierto = suma("tri") / Math.max(1, suma("tri_int")), mio = (p.est.total + (lado ? -1 : 1) * p.est.dif) / 2, suele = media((datos().equipos_partidos.actual[j.equipo] ?? []).filter((y) => y.fecha < p.fecha).map((y) => y.pf));
      if (m !== "reb" && (sube ? mio >= suele * 1.025 : mio <= suele * 0.975)) r.push(`${ya ? "se esperaban" : "se esperan"} ${Math.round(mio)} puntos de su equipo (de media, ${Math.round(suele)})`);
      if (m === "tri" && (sube ? x.t3 >= acierto * 1.06 : x.t3 <= acierto * 0.94)) r.push(`mete el ${pct(acierto)} de los que tira: lo normal es que ${sube ? "suba" : "baje"}`);
      const u15 = media(x.actual.slice(0, 15).map((y) => valor(y, m))), toca = v[m] / ((v.min * base[m]) / min); // cuánto le toca por minuto frente a lo de siempre
      if (sube ? u15 >= base[m] * 1.04 : u15 <= base[m] * 0.96) r.push(`${n1(u15)} en sus últimos 15 partidos`);
      else if (sube ? toca >= 1.05 : toca <= 0.95) r.push(`${ya ? "tenía" : "tiene"} ${sube ? "menos" : "más"} ${AL_LADO[m]} al lado`);
    }
    return mayuscula(r.slice(0, 2).join(" · ") || "un poco de todo: minutos, rival y compañeros");
  }

  // Por qué se puede enfriar una racha.
  function enContra(p, { j, x, lado, v, m }) {
    const ya = conResultado(p), r = [], w = bajas.regreso(j, p, m), suRival = rival(p, x, lado, m, false), min = media(x.actual.map((y) => y.min)), m5 = media(x.actual.slice(0, 5).map((y) => y.min));
    if (w) r.push(`${ya ? "volvió" : "vuelve"} ${esc(bajas.apellido(w.a))}: con él hace ${n1(w.con)}`);
    if (m5 - v.min >= 2.5) r.push(`${ya ? "se esperaban" : "se esperan"} menos minutos, unos ${Math.round(v.min)} (en esos 5, ${Math.round(m5)})`);
    else if (m5 - min < 2) r.push("jugando los minutos de siempre");
    if (suRival) r.push(suRival);
    return mayuscula(r.slice(0, 2).join(" · ") || "lo normal es que vuelva a lo suyo");
  }

  /* ---------- pantalla ---------- */
  const sello = (hizo, bien, si, no) => (hizo == null ? "" : `<span class="sello ${bien ? "bien" : ""}">${bien ? `✓ ${si}` : `✕ ${no}`}: hizo ${hizo}</span>`);
  const hecho = (j, p, m) => (conResultado(p) ? valor(partidoJugado(j, p), m) : null);
  const enlace = (p, j, m, lado) => `href="#/jugador/${j.id}/${m}/${lado}${conResultado(p) ? `/${p.id}` : ""}"`;
  const cumple = (p, s) => (s.sube ? hecho(s.j, p, s.m) > s.base[s.m] : hecho(s.j, p, s.m) < s.base[s.m]);
  const donde = (p, j, solo) => (solo ? "" : `<div class="gris peque">${j.equipo} ${contra(p, j.equipo)} · ${cuando(p)}</div>`); // con un solo partido ya se sabe
  function fila(p, s, solo) {
    const { j, v, base, m, otras, sube } = s, hizo = hecho(j, p, m), bien = hizo != null && cumple(p, s), casa = deCasa(p, j, m);
    const mas = otras.filter((z) => z !== "pra" || otras.length === 1).map((z) => `${n1(v[z])} ${NOMBRE[z]}`), u5 = media(s.x.actual.slice(0, 5).map((y) => valor(y, m)));
    return `<a class="pata ${bien ? "cumplida" : ""}" ${enlace(p, j, m, sube ? "mas" : "menos")}>${foto(j)}
      <div><div class="nombre">${esc(j.nombre)} ${conResultado(p) ? "" : lesion(j, p)}</div>
        <div class="peque">${motivos(p, s)}</div>
        <div class="gris peque">${[`Últ. 5: ${n1(u5)}${caliente(s.x, m, base[m]) ? " 🔥" : ""}`, casa && `línea ${n1(casa[0])}`, mas.length && `también ${lista(mas)}`].filter(Boolean).join(" · ")}</div>${donde(p, j, solo)}${sello(hizo, bien, sube ? "Subió" : "Bajó", sube ? "No subió" : "No bajó")}</div>
      <div class="num"><b class="grande-n">${n1(v[m])}</b><small>${NOMBRE[m]}<br>su media: ${n1(base[m])}</small></div></a>`;
  }
  function filaRacha(p, s, solo) {
    const { j, x, v, base, m, otras } = s, hizo = hecho(j, p, m), bien = hizo > base[m], casa = deCasa(p, j, m), cinco = x.actual.slice(0, 5).map((y) => valor(y, m)), ya = conResultado(p);
    return `<a class="pata ${hizo != null && bien ? "cumplida" : ""}" ${enlace(p, j, m, "mas")}>${foto(j)}
      <div><div class="nombre">${esc(j.nombre)} ${ya ? "" : lesion(j, p)}</div>
        <div class="cinco-ultimos num">${cinco.reverse().map((y) => (y > base[m] ? `<b>${y}</b>` : `<span>${y}</span>`)).join("")}</div>
        <div class="peque">${v[m] >= base[m] * ACOMPANA ? motivos(p, { ...s, sube: true }) : enContra(p, s)}</div>
        <div class="gris peque">${[`${ya ? "Se esperaban" : "Esperamos"} ${n1(v[m])}`, casa && `línea ${n1(casa[0])}`, otras.length && `también en ${lista(otras.map((z) => NOMBRE[z]))}`].filter(Boolean).join(" · ")}</div>${donde(p, j, solo)}${sello(hizo, bien, "Siguió", "Se enfrió")}</div>
      <div class="num"><b class="grande-n">${n1(media(cinco))}</b><small>${NOMBRE[m]}<br>en esos 5<br>su media: ${n1(base[m])}</small></div></a>`;
  }
  const partes = (l) => l.filter(Boolean).map((x, i, todas) => `<span class="junto">${x}${i < todas.length - 1 ? " ·" : ""}</span>`).join(" "); // que no se corten a la mitad
  // Por qué puede meter más o menos de los suyos. Si no hay nada claro, no se dice.
  function porTriples(p, s) {
    const d = destaca("tri", s.base.tri, s.v.tri);
    return d ? motivos(p, { ...s, m: "tri", sube: d > 0 }) : rival(p, s.x, s.lado, "tri", true) || rival(p, s.x, s.lado, "tri", false);
  }
  function filaTriples(p, s, solo) {
    const { j, x, v, t, fuerza } = s, n = A.nivel, hizo = hecho(j, p, "tri"), bien = hizo >= n, casa = deCasa(p, j, "tri"), ya = conResultado(p), por = porTriples(p, s), suya = casa && Math.ceil(casa[0]) === n;
    return `<a class="pata ${hizo != null && bien ? "cumplida" : ""}" ${enlace(p, j, "tri", "mas")}>${foto(j)}
      <div><div class="nombre">${esc(j.nombre)} ${ya ? "" : lesion(j, p)}</div>
        <div class="cinco-ultimos num">${t.slice(0, 5).reverse().map((y) => (y >= n ? `<b>${y}</b>` : `<span>${y}</span>`)).join("")}</div>
        <div class="peque">${partes([`${veces(t.slice(0, 10), n)} de 10`, `${veces(t, n)} de ${t.length} en total`])}</div>${por ? `<div class="peque">${por}</div>` : ""}
        <div class="gris peque">${partes([`Tira ${n1(media(x.actual.map((y) => y.tri_int)))}`, `${ya ? "esperábamos" : "esperamos"} ${n1(v.tri)}`])}</div>${donde(p, j, solo)}${vieneDe(s) ? sello(hizo, bien, "Repitió", "No repitió") : sello(hizo, bien, "Llegó", "No llegó")}</div>
      <div class="num"><b class="grande-n">${pct(fuerza)}</b><small>${n} o más${casa ? `<br>${suya ? `paga ${n2(casa[1])}` : `línea ${n1(casa[0])}`}` : ""}</small></div></a>`;
  }
  // Los triples que le tiran a cada uno de los dos equipos.
  function tiros(p) {
    const l = ["fuera", "casa"].map((lado) => [p[lado].tri, sim.contraEl(p, p[lado].tri, "t3i")]).filter(([, c]) => c);
    return l.length ? `<p class="tiros">Triples que les ${conResultado(p) ? "tiraban" : "tiran"} en cada partido: ${lista(l.map(([tri, c]) => `a <b>${corto(tri)}</b>, ${n1(c.suyo)}`))} (lo normal, ${n1(l[0][1].liga)}).</p>` : "";
  }
  function tipo(p) {
    const ya = conResultado(p), { ritmo, total, normal } = sim.comoSera(p);
    const como = [ritmo >= 0.015 ? "rápido" : ritmo <= -0.015 ? "lento" : "", total - normal >= 5 ? "de muchos puntos" : normal - total >= 5 ? "de pocos puntos" : ""].filter(Boolean);
    const equipos = ["fuera", "casa"].map((l) => p[l].tri).flatMap((tri) => {
      const cuales = (signo) => Object.entries(PERMITE).filter(([k, [u]]) => sim.frente(p, tri, "permite", k) * signo >= u).map(([, z]) => z[1]);
      const partes = [["más", cuales(1)], ["menos", cuales(-1)]].filter(([, l]) => l.length).map(([t, l]) => `${t} ${lista(l)}`);
      return `<li><b>${corto(tri)}</b> ${ya ? "permitía" : "permite"} ${partes.join("; ") || "lo normal en todo"}.</li>`;
    });
    return `<ul class="tipo-partido"><li><b>Partido ${como.length ? como.join(" y ") : "normal"}</b>: ${ya ? "se esperaban" : "se esperan"} ${Math.round(total)} puntos (lo habitual, ${Math.round(normal)}).</li>${equipos.join("")}</ul>`;
  }
  // Para los botones de la página del partido.
  const siguio = (p, s) => hecho(s.j, p, s.m) > s.base[s.m], llego = (p, s) => hecho(s.j, p, "tri") >= A.nivel;
  function cuantos(p) {
    const { mas, menos } = estudio(p);
    if (conResultado(p)) return mas.length ? `${mas.filter((s) => cumple(p, s)).length} de ${mas.length} subieron` : "";
    return [mas.length && `${mas.length} ${mas.length === 1 ? "sube" : "suben"}`, menos.length && `${menos.length} ${menos.length === 1 ? "baja" : "bajan"}`].filter(Boolean).join(", ");
  }
  function cuantosRacha(p) {
    const { siguen, enfrian } = estudio(p), l = [...siguen, ...enfrian], n = l.length;
    if (conResultado(p)) return n ? `${l.filter((s) => siguio(p, s)).length} de ${n} siguieron` : "";
    return n ? `${n} ${n === 1 ? "jugador" : "jugadores"}` : "";
  }
  function cuantosTriples(p) {
    const l = deTriples(p, true);
    return l.length ? (conResultado(p) ? `${l.filter((s) => llego(p, s)).length} de ${l.length} repitieron` : `${l.length} en racha de ${A.nivel}+`) : "";
  }

  // Lo común de las tres páginas: un partido o todos los del día, y las listas con su nota. Con partidos ya jugados, cuántos cumplieron; con los que faltan, lo que suele pasar.
  function pagina(id, ruta, titulo, texto, cuerpo, elegir = "") {
    const D = datos(), unico = id && D.partidos.find((p) => p.id === id);
    if (id && !unico) return noEncontrado();
    if (unico) ponerDia(unico.fecha);
    const partidos = (unico ? [unico] : D.partidos.filter((p) => p.fecha === dia())).filter((p) => p.estado !== "aplazado" && sim.esperados(p).size);
    let ocultas = 0;
    const bloque = (h2, cual, fila, bien, frase, suele, vacio = "") => {
      const l = partidos.flatMap((p) => cual(p).map((s) => ({ p, s }))).sort((x, y) => y.s.fuerza - x.s.fuerza);
      if (!l.length) return vacio && `<section class="bloque"><h2>${h2}</h2><p class="gris peque nota-baja">${vacio}</p></section>`;
      const ve = A.todos || unico ? l : l.slice(0, TOPE), jugados = l.filter((x) => conResultado(x.p));
      ocultas += l.length - ve.length;
      return `<section class="bloque"><h2>${h2}</h2><p class="gris peque nota-baja">${[jugados.length && `${frase}: ${jugados.filter((x) => bien(x.p, x.s)).length} de ${jugados.length}.`, jugados.length < l.length && suele].filter(Boolean).join(" ")}</p>
        <div class="lista patas-lista">${ve.map((x) => fila(x.p, x.s, Boolean(unico))).join("")}</div></section>`;
    };
    const dentro = partidos.length ? cuerpo(bloque, unico, partidos) : `<p class="vacio">Aún no hay datos para calcularlo.</p>`;
    vista.innerHTML = `<button class="volver" data-volver="${unico ? `#/partido/${unico.id}` : "#/partidos"}">‹ Volver</button>
      <div class="cabecera portada"><h1>${titulo}</h1><p class="gris">${texto}</p></div>
      ${dias()}
      ${elegir}
      ${unico ? `<div class="solo-partido"><span>Solo <b>${corto(unico.fuera.tri)} en ${corto(unico.casa.tri)}</b></span><a class="enlace" href="#/${ruta}">Ver todos los partidos</a></div>` : ""}
      ${dentro}
      ${ocultas ? `<button class="boton mas-filas" data-seguir-todos>Ver más (${ocultas})</button>` : ""}`;
  }
  const pintar = (id) => pagina(id, "seguir", "Jugadores a seguir", "Quién puede hacer más o menos de lo suyo por las bajas, el rival y los minutos.", (bloque, unico) => `${unico ? tipo(unico) : ""}
    ${bloque("Más de lo suyo", (p) => estudio(p).mas, fila, cumple, "Pasaron su media", `En casos así, el ${ACERTO.mas[0]} % pasó de su media (lo normal, el ${ACERTO.mas[1]} %). <b>La casa también lo cuenta:</b> compáralo con su línea.`, "No se espera a nadie muy por encima de su media.")}
    ${bloque("Menos de lo suyo", (p) => estudio(p).menos, fila, cumple, "Se quedaron por debajo de su media", `En casos así, el ${ACERTO.menos[0]} % no llegó a su media (lo normal, el ${ACERTO.menos[1]} %).`)}`);
  const pintarRacha = (id) => pagina(id, "racha", "🔥 En racha", "Quién viene haciendo mucho más de lo suyo en sus últimos 5 partidos.", (bloque) => `
    ${bloque("Puede seguir así", (p) => estudio(p).siguen, filaRacha, siguio, "Siguieron por encima de su media", `Le acompañan los minutos, las bajas o el rival: el ${SIGUIO.si} % volvió a pasar de su media (lo normal, el ${SIGUIO.normal} %). Repetir lo de esos 5 partidos cuesta más: el ${SIGUIO.repite} %.`, "Nadie viene en racha con el partido a favor.")}
    ${bloque("Se puede enfriar", (p) => estudio(p).enfrian, filaRacha, siguio, "Siguieron por encima de su media", `También viene fuerte, pero no esperamos que siga: el ${SIGUIO.no} % pasó de su media, casi como cualquier otro día.`)}
    <p class="gris peque">Las rachas de triples están en su propio botón: <a class="junto" href="#/triples${id ? `/${esc(id)}` : ""}">🎯 <u>Triples</u></a>.</p>`);
  const pintarTriples = (id) => pagina(id, "triples", "🎯 Triples", "Quién viene en racha y qué opciones tiene cada uno de llegar.", (bloque, unico, partidos) => `${unico ? tiros(unico) : ""}
    ${bloque("🔥 En racha", (p) => deTriples(p, true), filaTriples, llego, "Repitieron", `Lo han hecho en 4 o en los 5 últimos partidos (los cuadros). El porcentaje cuenta lo que tira cada uno, sus minutos, las bajas y el rival: de los que damos al 75&nbsp;%, lo hacen 3 de cada 4.`, `Nadie viene de meter ${A.nivel} o más en 4 de sus 5 últimos partidos.`)}
    ${bloque("Otros con opciones", (p) => deTriples(p, false), filaTriples, llego, "Llegaron", "")}
    ${partidos.some((p) => p.cuotas?.jug) ? `<p class="gris peque">Las cuotas son de DraftKings, que paga casi lo mismo que Bet365. Mira siempre la tuya antes de apostar.</p>` : ""}`,
    `<div class="segmento tipo-f" role="group" aria-label="Cuántos triples">${Object.keys(DESDE).map((n) => `<button data-triples="${n}" data-foco="tr-${n}" ${pulsado(Number(n) === A.nivel)}>${n} o más</button>`).join("")}</div>`);
  function clic(d) {
    if (d.triples) A.nivel = Number(d.triples); else if ("seguirTodos" in d) A.todos = true; else return false;
    return true;
  }

  // En la ficha de un jugador, con los triples: cuántas veces llega a cada nivel y qué opción tiene hoy.
  function niveles(j, p, actual) {
    if (!actual.length) return "";
    const t = actual.map((y) => y.tri), mu = sim.espera(j, p, "tri"), ultimos = (k, n) => `${veces(t.slice(0, k), n)}/${Math.min(k, t.length)}`;
    const filas = [1, 2, 3, 4, 5, 6, 7].filter((n) => n <= 2 || veces(t, n) >= t.length * 0.08);
    return `<section class="panel"><h2>Triples por niveles</h2><div class="tabla"><table><thead><tr><th>Mete</th><th>Últ. 5</th><th>Últ. 10</th><th>Temporada</th>${mu == null ? "" : `<th>${conResultado(p) ? "Ese día" : "Próximo"}</th>`}</tr></thead><tbody>
      ${filas.map((n) => `<tr><td>${n} o más</td><td>${ultimos(5, n)}</td><td>${ultimos(10, n)}</td><td>${veces(t, n)}/${t.length} <small class="gris">${pct(veces(t, n) / t.length)}</small></td>${mu == null ? "" : `<td class="clave">${pct(llega(mu, n))}</td>`}</tr>`).join("")}</tbody></table></div>
      ${mu == null ? "" : `<p class="gris peque pie-tabla">La última columna es la probabilidad ${conResultado(p) ? "que tenía" : "para su próximo partido"}, contando minutos, bajas y rival: ${n1(mu)} triples esperados.</p>`}</section>`;
  }
  return { A, pintar, pintarRacha, pintarTriples, clic, cuantos, cuantosRacha, cuantosTriples, niveles, estudio, calor, motivos };
}
