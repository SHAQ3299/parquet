// Efecto baja: qué hacen los compañeros cuando falta un habitual, y quién suele bajar cuando vuelve.
import { MERCADOS, media, valor } from "./calculo.js?v=79cd046f38";

// Medido en diciembre de 2026 con 20.000 casos de dos temporadas. Lo que cambia un jugador sin el ausente se repite solo en parte:
// con n partidos sin él se cuenta n / (n + FRENO). Si faltan varios manda el que más le cambia: sumarlos acertaba menos.
// Cuando lo normal era que bajase, bajó solo la mitad: se cuenta a medias.
// Con esto se decide quién sale; el número que se espera de él es el del simulador, que además cuenta el rival, los minutos y lo reciente, y falla menos.
// En triples, los que mete sin el ausente no dicen nada (casi todo es suerte): se miran los que tira y los minutos.
// La casa también lo sabe: apostar «más» a los que subían devolvió 9,1 € de cada 10 (172 apuestas).
const FRENO = { min: 4, pts: 12, reb: 20, ast: 12, tri: 12, pra: 7, pr: 9, pa: 9, ra: 12 };
const NOTABLE = { min: 2, pts: 1.5, reb: 0.5, ast: 0.5, tri: 0.25, pra: 2, pr: 2, pa: 2, ra: 0.8 }; // desde cuánto merece la pena decirlo
// De los que salen aquí, % que pasó de su media, y el de cualquier jugador un día normal. Medido con 608 partidos ya jugados, sabiendo solo lo de antes.
const PASARON = { min: [81, 59], pts: [68, 51], reb: [63, 48], ast: [68, 49], tri: [60, 42], pra: [69, 53] };
// Cuando el ausente volvía tras 3 partidos o más, 7 de cada 10 quedaron por debajo de sus últimos 5 partidos: 3,5 puntos menos de media.
const REGRESO = { min: 5, pts: 4, reb: 1.5, ast: 1.5, tri: 1, pra: 5, pr: 5, pa: 5, ra: 2 };
const HUECO = { pts: 12, reb: 5, ast: 3.5, tri: 1.6, pra: 20 }; // lo que tienen que hacer los que faltan para que se note en los demás
const VER = [["pts", "Puntos"], ["reb", "Rebotes"], ["ast", "Asist."], ["tri", "Triples"], ["pra", "P+R+A"], ["min", "Minutos"]];
const TOPE = 8;

export function crearBajas({ datos, esc, n1, pulsado, foto, lesion, estadoLesion, noJuega, detalleLesion, partidoJugado, conResultado,
  contra, cuando, deCasa, espera, vista, dia, ponerDia, dias, noEncontrado }) {
  const A = { m: "pts", todos: false };
  let memo = {};
  const memoria = () => (memo.D === datos() ? memo : (memo = { D: datos(), equipo: {}, pares: new Map(), partidos: new Map() }));
  const clave = (x) => x.fecha + x.rival;
  const de = (m) => (x) => (m === "min" ? x.min : valor(x, m));
  const compara = (m) => (m === "tri" ? (x) => x.tri_int : de(m)); // lo que se compara con el ausente y sin él
  const que = (m) => (m === "min" ? "minutos" : MERCADOS[m].nombre.toLowerCase());
  const partidos = (n) => `${n} ${n === 1 ? "partido" : "partidos"}`;
  const signo = (x) => `${x < 0 ? "−" : "+"}${n1(Math.abs(x))}`;
  // El apellido basta, salvo que en el equipo haya dos iguales.
  const apellido = (j) => {
    const corto = (x) => x.nombre.split(" ").slice(1).join(" ") || x.nombre;
    return datos().jugadores.some((x) => x !== j && x.equipo === j.equipo && corto(x) === corto(j)) ? j.nombre : corto(j);
  };

  /* ---------- cálculo ---------- */
  // Con qué equipo se jugó cada partido: en una fecha, contra un rival solo pudo jugar uno.
  const equipoDe = (temporada) => (memoria().equipo[temporada] ??= new Map(Object.entries(datos().equipos_partidos[temporada]).flatMap(([tri, l]) => l.map((x) => [clave(x), tri]))));
  const propios = (j) => j.actual.filter((x) => equipoDe("actual").get(clave(x)) === j.equipo);
  // En un partido pasado, quien después jugó con otro equipo todavía no era de este.
  const eraSuyo = (j, p) => p.estado !== "final" || !j.actual.some((x) => x.fecha >= p.fecha && equipoDe("actual").get(clave(x)) !== j.equipo);
  const antes = (l, p) => (p?.estado === "final" ? l.filter((x) => x.fecha < p.fecha) : l);

  // Los partidos de un jugador con un compañero y sin él, desde que el compañero debutó en ese equipo.
  function reparto(j, a, temporada = "actual") {
    const pares = memoria().pares, k = `${temporada}|${j.id}|${a.id}`;
    if (!pares.has(k)) {
      const equipo = equipoDe(temporada), suyos = new Set(a[temporada].map(clave)), tramos = {}, r = { con: [], sin: [] };
      a[temporada].forEach((x, i) => { (tramos[equipo.get(clave(x))] ??= { hasta: i ? x.fecha : "9999" }).desde = x.fecha; }); // del más reciente al más antiguo
      for (const x of j[temporada]) {
        const t = tramos[equipo.get(clave(x))];
        if (suyos.has(clave(x))) r.con.push(x); else if (t && x.fecha > t.desde && x.fecha < t.hasta) r.sin.push(x);
      }
      pares.set(k, r);
    }
    return pares.get(k);
  }

  const falta = (j, p) => (conResultado(p) ? !partidoJugado(j, p) : noJuega(j, p));
  const duda = (j, p) => !conResultado(p) && ["cuestionable", "duda"].includes(estadoLesion(j, p));
  // Los dos equipos de un partido: habituales que faltan, los que están en duda, los que vuelven y el resto.
  // «Apenas»: faltan o están en duda, pero han jugado tan poco que no hay efecto que medir.
  function estudio(p) {
    const hechos = memoria().partidos;
    if (!hechos.has(p.id)) hechos.set(p.id, [p.fuera.tri, p.casa.tri].map((tri) => {
      const todos = datos().jugadores.filter((j) => j.equipo === tri && eraSuyo(j, p)).map((j) => { const l = antes(propios(j), p); return { j, l, min: media(l.map((x) => x.min)) ?? 0 }; }).sort((a, b) => b.min - a.min);
      const habituales = todos.filter((x) => x.l.length >= 5 && x.min >= 20), juegos = antes(datos().equipos_partidos.actual[tri] ?? [], p);
      const vuelven = habituales.filter((x) => !falta(x.j, p)).map((x) => ({ ...x, perdidos: juegos.filter((g) => g.fecha > x.l[0].fecha).length })).filter((x) => x.perdidos >= 3);
      return { tri, p, vuelven, faltan: habituales.filter((x) => falta(x.j, p)), dudan: habituales.filter((x) => duda(x.j, p)), apenas: todos.filter((x) => !habituales.includes(x) && media(antes(x.j.actual, p).map((y) => y.min)) >= 12 && (falta(x.j, p) || duda(x.j, p))), resto: todos.filter((x) => x.l.length >= 8 && x.min >= 12 && !falta(x.j, p)) };
    }));
    return hechos.get(p.id);
  }
  const suEquipo = (j, p) => estudio(p).find((x) => x.tri === j.equipo);
  const comparar = (j, a, p, f) => {
    const r = reparto(j, a), con = antes(r.con, p), sin = antes(r.sin, p);
    return { a, n: sin.length, nCon: con.length, sin: media(sin.map(f)), con: media(con.map(f)) };
  };

  // Cómo le afectan esas bajas a un jugador: { a: el ausente que más le cambia, sin y con él, base: su media, cambio }. null si no hay con qué comparar.
  function efecto(j, p, m, ausentes = (p && suEquipo(j, p)?.faltan.map((x) => x.j)) ?? []) {
    const l = antes(propios(j), p);
    if (!FRENO[m] || l.length < 8) return null;
    const suma = (c) => l.reduce((s, x) => s + x[c], 0), base = media(l.map(de(m))), parte = (x, c, normal) => ((x[c] - normal) * x.n) / (x.n + FRENO[c === "min" ? "min" : m]);
    const mejor = ausentes.filter((a) => a !== j).map((a) => comparar(j, a, p, compara(m))).filter((x) => x.n && x.nCon >= 3).map((x) => {
      if (m !== "tri") return { ...x, cambio: parte(x, "sin", base) };
      const tira = parte(x, "sin", suma("tri_int") / l.length) * (suma("tri") + 0.355 * 90) / (suma("tri_int") + 90), min = comparar(j, x.a, p, de("min")).sin;
      return { ...x, cambio: (tira + parte({ n: x.n, min }, "min", suma("min") / l.length) * suma("tri") / suma("min")) / 2 };
    }).sort((x, y) => Math.abs(y.cambio) - Math.abs(x.cambio))[0];
    return mejor ? { ...mejor, cambio: mejor.cambio * (mejor.cambio < 0 ? 0.5 : 1), base } : null;
  }
  const previsto = (j, p, m, e) => espera(j, p, m) ?? e.base + e.cambio;
  // Hace bastante más que con el ausente, pero este ya ha faltado tanto que la media de la temporada lo cuenta en buena parte.
  const yaContado = (e, m) => e && e.cambio > 0 && e.cambio < NOTABLE[m] && e.n >= 5 && (e.sin - e.con) * (m === "tri" ? 0.355 : 1) >= REGRESO[m]; // en triples se comparan los que tira
  const importa = (e, m) => Boolean(e) && (e.cambio >= NOTABLE[m] || yaContado(e, m));
  // El compañero que vuelve y sin el que hacía bastante más. null si no lo hay o si sus últimos partidos no están inflados.
  function regreso(j, p, m) {
    const l = antes(propios(j), p), t = p && suEquipo(j, p);
    if (!REGRESO[m] || l.length < 8 || !t) return null;
    const base = media(l.map(de(m))), ultimos = media(l.slice(0, 5).map(de(m)));
    const x = t.vuelven.filter((v) => v.j !== j).map((v) => ({ ...comparar(j, v.j, p, de(m)), perdidos: v.perdidos, quiza: duda(v.j, p) }))
      .filter((v) => v.n >= 3 && v.nCon >= 3 && v.sin - v.con >= REGRESO[m]).sort((v, w) => w.sin - w.con - v.sin + v.con)[0];
    return x && ultimos > base ? { ...x, base, ultimos } : null;
  }

  /* ---------- frases para otras pantallas ---------- */
  const vuelta = (p, quiza) => (quiza ? "Puede volver" : conResultado(p) ? "Volvió" : "Vuelve");
  const hace = (x, m) => (m === "tri" ? `tira ${n1(x)} triples` : `${n1(x)} de media`);
  // Lo que hay que saber de una apuesta por las bajas: { lado: a cuál favorece, texto }. null si no cambia bastante.
  function aviso(j, p, m) {
    const e = efecto(j, p, m);
    if (e && Math.abs(e.cambio) >= NOTABLE[m]) return { lado: e.cambio > 0 ? "mas" : "menos", texto: `${conResultado(p) ? "faltó" : "falta"} ${apellido(e.a)}. Sin él, ${hace(e.sin, m)} en ${partidos(e.n)}; con él, ${n1(e.con)}` };
    const r = regreso(j, p, m);
    return r ? { lado: "menos", texto: `${vuelta(p, r.quiza).toLowerCase()} ${apellido(r.a)}. Con él, ${n1(r.con)} de media; sin él, ${n1(r.sin)}` } : null;
  }
  function contexto(j, p, m) {
    const e = efecto(j, p, m), r = regreso(j, p, m), items = [];
    if (e) items.push([`Sin ${apellido(e.a)} (${conResultado(p) ? "no jugó" : "no juega"})`, `${m === "tri" ? `Tira ${n1(e.sin)} triples` : `Media de ${n1(e.sin)}`} en ${partidos(e.n)}; con él, ${n1(e.con)} en ${e.nCon}`]);
    if (r) items.push([`${vuelta(p, r.quiza)} ${apellido(r.a)}, tras ${partidos(r.perdidos)}`, `Con él hace ${n1(r.con)}; sin él, ${n1(r.sin)}. Sus últimos partidos engañan`]);
    return items;
  }
  // En la página del partido, bajo cada ausente: los dos que más suben en puntos frente a cuando juega. Con pocos partidos, con él o sin él, la subida cuenta menos.
  function suben(a, p) {
    const fuerza = (e) => { const k = (e.n * e.nCon) / (e.n + e.nCon); return ((e.sin - e.con) * k) / (k + FRENO.pts); };
    const l = (suEquipo(a, p)?.resto ?? []).flatMap(({ j }) => { const e = efecto(j, p, "pts", [a]); return e && fuerza(e) >= 1 ? [{ j, e }] : []; }).sort((x, y) => fuerza(y.e) - fuerza(x.e)).slice(0, 2);
    return l.map(({ j, e }) => `${esc(apellido(j))}, de ${n1(e.con)} a ${n1(e.sin)} puntos`).join("; ");
  }
  // Los habituales que faltan y lo que hacían en eso (los dos que más): se lo reparten los demás. null si no dejan un hueco grande.
  function hueco(j, p, m) {
    const l = (suEquipo(j, p)?.faltan ?? []).filter((y) => y.j !== j).map((y) => ({ a: y.j, media: media(y.l.map(de(m))) })).filter((y) => y.media >= HUECO[m] * 0.4).sort((y, z) => z.media - y.media).slice(0, 2);
    const suma = l.reduce((s, y) => s + y.media, 0);
    return suma >= HUECO[m] ? { quienes: l.map((y) => y.a), suma } : null;
  }
  // Lo contrario: juega hoy un compañero con el que hace bastante menos que sin él.
  function conOtro(j, p, m) {
    return (suEquipo(j, p)?.resto ?? []).filter((y) => y.j !== j && y.min >= 20).map((y) => comparar(j, y.j, p, de(m))).filter((y) => y.n >= 4 && y.nCon >= 4 && y.sin - y.con >= REGRESO[m] * 0.6).sort((y, z) => z.sin - z.con - y.sin + y.con)[0] ?? null;
  }
  const vuelven = (tri, p) => estudio(p).find((x) => x.tri === tri).vuelven.map((x) => `${vuelta(p, duda(x.j, p))} ${esc(x.j.nombre)}, tras ${partidos(x.perdidos)}`);

  // Para el botón de la página del partido: cuántos faltan, los mismos que salen en ella (12 minutos o más por partido).
  function cuantos(p) {
    const l = estudio(p).flatMap((t) => [...t.faltan, ...t.dudan, ...t.apenas]), faltan = l.filter((x) => falta(x.j, p)).length, dudan = l.length - faltan;
    if (conResultado(p)) return faltan ? `${faltan} no ${faltan === 1 ? "jugó" : "jugaron"}` : "";
    return [faltan && `${faltan} ${faltan === 1 ? "baja" : "bajas"}`, dudan && `${dudan} ${dudan === 1 ? "duda" : "dudas"}`].filter(Boolean).join(", ");
  }

  // Para el filtro de la ficha: habituales de su equipo con los que se puede comparar, primero los que faltan hoy.
  function companeros(j, p) {
    const fuera = new Set(((p && suEquipo(j, p)?.faltan) ?? []).map((x) => x.j)), cuenta = (a, k) => antes(reparto(j, a)[k], p).length + reparto(j, a, "anterior")[k].length;
    return datos().jugadores.filter((a) => a !== j && a.equipo === j.equipo && (a.minutos >= 20 || fuera.has(a))).map((a) => ({ a, nombre: apellido(a), sin: cuenta(a, "sin"), con: cuenta(a, "con") }))
      .filter((x) => x.sin && x.con).sort((x, y) => fuera.has(y.a) - fuera.has(x.a) || y.a.minutos - x.a.minutos);
  }

  /* ---------- pantalla ---------- */
  const enlace = (j, a, p) => `href="#/jugador/${j.id}/${A.m === "min" ? "pts" : A.m}/mas${conResultado(p) ? `/${p.id}` : ""}" data-companero="${j.id}|sin:${a.id}"`;
  const sello = (hizo, bien, si, no) => (hizo == null ? "" : `<span class="sello ${bien ? "bien" : ""}">${bien ? `✓ ${si}` : `✕ ${no}`}: hizo ${hizo}</span>`);
  const hecho = (j, p) => { const x = conResultado(p) && partidoJugado(j, p); return x ? de(A.m)(x) : null; };

  function filaSube({ j, p, e, hoy }) {
    const casa = A.m === "min" ? null : deCasa(p, j, A.m), hizo = hecho(j, p), bien = hizo != null && hizo > e.base;
    return `<a class="pata ${bien ? "cumplida" : ""}" ${enlace(j, e.a, p)}>${foto(j)}
      <div><div class="nombre">${esc(j.nombre)} ${conResultado(p) ? "" : lesion(j, p)}</div>
        <div>Sin ${esc(apellido(e.a))}${A.m === "tri" ? ` tira <b>${n1(e.sin)}</b> triples` : `, <b>${n1(e.sin)}</b>`}; con él, ${n1(e.con)}</div>
        <div class="gris peque">${partidos(e.n)} sin él${casa ? ` · línea ${n1(casa[0])}` : ""}<br>${j.equipo} ${contra(p, j.equipo)} · ${cuando(p)}</div>${sello(hizo, bien, "Subió", "No subió")}</div>
      <div class="num"><b class="grande-n">${n1(hoy)}</b><small>esperado<br>su media: ${n1(e.base)}</small></div></a>`;
  }
  function filaVuelve({ j, p, r }) {
    const hizo = hecho(j, p), bien = hizo != null && hizo < r.ultimos;
    return `<a class="pata" ${enlace(j, r.a, p).replace("|sin:", "|con:")}>${foto(j)}
      <div><div class="nombre">${esc(j.nombre)} ${conResultado(p) ? "" : lesion(j, p)}</div>
        <div>${vuelta(p, r.quiza)} ${esc(apellido(r.a))}. Con él, <b>${n1(r.con)}</b>; sin él, ${n1(r.sin)}</div>
        <div class="gris peque">${j.equipo} ${contra(p, j.equipo)} · ${cuando(p)}</div>${sello(hizo, bien, "Bajó", "No bajó")}</div>
      <div class="num"><b class="grande-n">${n1(espera(j, p, A.m) ?? r.base)}</b><small>esperado<br>últ. 5: ${n1(r.ultimos)}</small></div></a>`;
  }
  function detalle(x, t) {
    const { p } = t, { j: a } = x, m = A.m;
    const l = t.resto.filter(({ j }) => j !== a).map(({ j }) => ({ j, ...comparar(j, a, p, compara(m)), e: efecto(j, p, m, [a]) })).filter((y) => y.n && y.nCon).sort((y, z) => (z.e?.cambio ?? 0) - (y.e?.cambio ?? 0));
    const info = conResultado(p) ? "" : detalleLesion(a, p);
    return `<details class="panel falta" data-falta="${p.id}-${a.id}"${abiertas.has(`${p.id}-${a.id}`) ? " open" : ""}><summary>${foto(a)}<span><b>${esc(a.nombre)}</b> ${conResultado(p) ? '<span class="etiqueta">No jugó</span>' : lesion(a, p)}<small class="gris">${a.equipo} ${contra(p, a.equipo)} · ${n1(x.min)} min y ${n1(media(x.l.map((y) => y.pts)))} pts${info ? `<br>${esc(info[0].toUpperCase() + info.slice(1))}` : ""}</small></span></summary>
      ${l.length ? `<div class="tabla"><table><thead><tr><th>${m === "tri" ? "Triples que tira" : que(m)[0].toUpperCase() + que(m).slice(1)}</th><th>Con él</th><th>Sin él</th><th>Cambio</th></tr></thead><tbody>${l.map((y) => `<tr><td><a ${enlace(y.j, a, p)}>${esc(y.j.nombre)}</a></td><td>${n1(y.con)} <small class="gris">(${y.nCon})</small></td><td class="clave">${n1(y.sin)} <small class="gris">(${y.n})</small></td><td>${signo(y.sin - y.con)}</td></tr>`).join("")}</tbody></table></div><p class="gris peque pie-tabla">Entre paréntesis, los partidos.</p>` : `<p class="gris peque">Todavía no han jugado sin él esta temporada: no hay con qué comparar.</p>`}</details>`;
  }
  const abiertas = new Set();

  function pintar(id) {
    const D = datos(), unico = id && D.partidos.find((p) => p.id === id);
    if (id && !unico) return noEncontrado();
    if (unico) ponerDia(unico.fecha);
    const elegidos = unico ? [unico] : D.partidos.filter((p) => p.fecha === dia() && p.estado !== "aplazado"), equipos = elegidos.flatMap(estudio), m = A.m;
    const efectos = equipos.flatMap((t) => t.resto.flatMap(({ j }) => { const e = efecto(j, t.p, m); return importa(e, m) ? [{ j, p: t.p, e, hoy: previsto(j, t.p, m, e) }] : []; })), sube = (x) => x.hoy - x.e.base;
    const suben = efectos.filter((x) => sube(x) >= NOTABLE[m]).sort((x, y) => sube(y) - sube(x)), ya = efectos.filter((x) => sube(x) < NOTABLE[m] && sube(x) > 0).sort((x, y) => sube(y) - sube(x)), mas = (l) => (A.todos || unico ? l : l.slice(0, TOPE));
    const bajan = equipos.flatMap((t) => (t.vuelven.length ? t.resto : []).flatMap(({ j }) => { const r = regreso(j, t.p, m); return r ? [{ j, p: t.p, r }] : []; })).sort((x, y) => y.r.sin - y.r.con - x.r.sin + x.r.con);
    const ausentes = equipos.flatMap((t) => [...t.faltan, ...t.dudan].map((x) => detalle(x, t))), jugados = suben.filter((x) => hecho(x.j, x.p) != null), bien = jugados.filter((x) => hecho(x.j, x.p) > x.e.base).length;
    const apenas = unico ? equipos.flatMap((t) => t.apenas) : [], nombres = apenas.map((x) => `${esc(x.j.nombre)} (${!x.l.length ? "aún no se ha estrenado con ellos" : x.l.length < 5 ? `solo ${partidos(x.l.length)}` : `${n1(x.min)} min por partido`})`);
    const ocultas = [suben, ya].reduce((s, l) => s + l.length - mas(l).length, 0), c = (tri) => esc(D.equipos[tri]?.corto ?? tri);
    const elegir = VER.map(([k, t]) => `<button data-baja-m="${k}" data-foco="ba-${k}" ${pulsado(k === m)}>${t}</button>`).join("");
    vista.innerHTML = `<button class="volver" data-volver="#/partidos">‹ Volver</button>
      <div class="cabecera portada"><h1>Efecto baja</h1><p class="gris">Quién hace más cuando falta un compañero, y quién baja cuando vuelve.</p></div>
      ${dias()}
      <div class="segmento tipo-f seis" role="group" aria-label="Estadística">${elegir}</div>
      ${unico ? `<div class="solo-partido"><span>Solo <b>${c(unico.fuera.tri)} en ${c(unico.casa.tri)}</b></span><a class="enlace" href="#/bajas">Ver todos los partidos</a></div>` : ""}
      <section class="bloque"><h2>${jugados.length ? `Subieron ${bien} de ${jugados.length}` : "Los que más suben"}</h2>
        ${suben.length ? `<p class="gris peque nota-baja">El número grande es lo que espera el simulador: cuenta la baja, sus minutos y el rival. En casos así, el ${PASARON[m][0]} % pasó de su media (lo normal, el ${PASARON[m][1]} %). <b>La casa también cuenta las bajas:</b> compáralo con su línea${suben.some((x) => m !== "min" && deCasa(x.p, x.j, m)) ? " (la que sale es de DraftKings)" : ""}.</p>
        <div class="lista patas-lista">${mas(suben).map((x) => filaSube(x)).join("")}</div>`
        : `<p class="vacio">${ausentes.length ? `Con estas bajas, nadie sube bastante por encima de su media en ${que(m)}.` : "No falta ningún habitual."}</p>`}</section>
      ${ya.length ? `<section class="bloque"><h2>También hacen más sin él</h2><p class="gris peque nota-baja">Solo esperamos un poco más que su media: o su compañero ya se ha perdido tantos partidos que la media lo cuenta, o el rival permite poco.</p>
        <div class="lista patas-lista">${mas(ya).map((x) => filaSube(x)).join("")}</div></section>` : ""}
      ${ocultas ? `<button class="boton mas-filas" data-baja-todos>Ver más (${ocultas})</button>` : ""}
      ${bajan.length ? `<section class="bloque"><h2>Ojo: vuelve un compañero</h2><p class="gris peque nota-baja">Han jugado sus últimos partidos sin él y sus rachas engañan. En dos temporadas, 7 de cada 10 bajaron frente a sus últimos 5 partidos.</p><div class="lista patas-lista">${bajan.slice(0, TOPE).map(filaVuelve).join("")}</div></section>` : ""}
      ${ausentes.length ? `<section class="bloque"><h2>Bajas y dudas, una a una</h2><div class="duo faltan">${ausentes.join("")}</div></section>` : ""}
      ${nombres.length ? `<p class="gris peque">${ausentes.length ? "Además, " : ""}${conResultado(unico) ? "no jugaron" : "faltan o están en duda"} ${new Intl.ListFormat("es").format(nombres)}. Con lo poco que han jugado aquí no hay efecto que medir.</p>` : ""}`;
  }
  function clic(d) {
    if (d.bajaM) A.m = d.bajaM; else if ("bajaTodos" in d) A.todos = true; else return false;
    return true;
  }
  vista.addEventListener("toggle", (e) => { const k = e.target.dataset?.falta; if (k) abiertas[e.target.open ? "add" : "delete"](k); }, true);
  return { A, pintar, clic, reparto, efecto, importa, previsto, regreso, hueco, conOtro, apellido, aviso, contexto, suben, vuelven, cuantos, eraSuyo, companeros };
}
