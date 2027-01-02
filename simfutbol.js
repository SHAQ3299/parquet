// Simulador de fútbol: cada marcador posible con su probabilidad y un partido de ejemplo, minuto a minuto.
// Usa las mismas estimaciones que el resto de la app, así que los porcentajes coinciden con los de cada partido.
const TIPOS = { normal: "Lo esperado", cerrado: "Cerrado", goleada: "Goleada", sorpresa: "Sorpresa" };
const SIGUE = { goles: "Marca", asis: "Asiste", tarjeta: "Ve tarjeta" };
// Medido con los 2.489 goles y los 7.892 cambios de esta temporada en las cinco ligas.
const PROPIA = 0.035, PENALTI = 0.07, ASISTIDO = 0.76; // el asistente, sin contar penaltis ni goles en propia
const GOLES_CADA_15 = [13.5, 14.3, 16.8, 15.9, 15.6, 23.7]; // en qué cuarto de hora se marcan, con los descuentos dentro
const minutoDeCambio = () => (Math.random() < 0.1 ? 46 : 55 + Math.floor(33 * Math.random()));
const VERBO = { goles: ["Marcó", "No marcó"], asis: ["Dio asistencia", "No asistió"], tarjeta: ["Vio tarjeta", "No vio tarjeta"] };

export function crearSimuladorFutbol(ctx) {
  const { esc, n1, n2, pct, pulsado, opcion, vista, datos, dia, ponerDia, dias, ligas, equipo, escudo, cruce, cuando, marcadores, conteos, probJugador, goleadores, ausente, sinEmpezar, historia, reparteAsistencia, ruta, rutaSim, rutaJ, etiquetaAusente } = ctx;
  const A = { id: null, tipo: "normal", jugador: null, mercado: "goles" };
  let hecho = null; // último partido de ejemplo: { id, … }
  const simulable = (p) => p.est && sinEmpezar(p);
  const azar = Math.random;
  const sortear = (l, peso) => { let x = azar() * l.reduce((s, y) => s + peso(y), 0); for (const y of l) if ((x -= peso(y)) < 0) return y; return l.at(-1); }; // sin nadie en la lista: undefined

  // Los once que más han jugado últimamente y los cinco siguientes, que entran por alguien de su puesto si lo hay.
  function convocados(p, lado) {
    const id = p[lado].id, h = historia(id, p), fechas = new Set([...h.actual, ...h.anterior].slice(0, 6).map((x) => x.fecha));
    const l = datos().jugadores.filter((j) => j.equipo === id && !ausente(p, j)).map((j) => {
      const suyos = [...j.actual, ...j.anterior], ultimos = suyos.slice(0, 8), suele = Math.max(15, ultimos.reduce((s, x) => s + x.min, 0) / ultimos.length);
      // La probabilidad es para lo que suele jugar: aquí hace falta por minuto, que un suplente la tiene en menos rato.
      const ritmo = (m) => -Math.log(1 - (probJugador(p, j.id, m) ?? 0)) / suele;
      return { j, suele, entra: 0, sale: 99, min: suyos.reduce((s, x) => s + (fechas.has(x.fecha) ? x.min : 0), 0), gol: ritmo("goles"), pega: ritmo("tarjeta") };
    }).sort((a, b) => b.min - a.min);
    const campo = l.filter((x) => x.j.puesto !== "P" && x.min), once = [...l.filter((x) => x.j.puesto === "P").slice(0, 1), ...campo.slice(0, 10)];
    const cambios = campo.slice(10, 15).map((x) => ({ ...x, entra: minutoDeCambio() })).sort((a, b) => a.entra - b.entra).flatMap((x) => {
      const quedan = once.filter((y) => y.j.puesto !== "P" && y.sale === 99), iguales = quedan.filter((y) => y.j.puesto === x.j.puesto), por = sortear(iguales.length ? iguales : quedan, () => 1);
      if (por) por.sale = x.entra;
      return por ? [{ ...x, por: por.j }] : [];
    });
    const todos = [...once, ...cambios];
    return { once, cambios, todos, en: (min) => todos.filter((x) => x.entra < min && min <= x.sale) }; // quién está en el campo en ese minuto
  }

  function jugar(p) {
    const celdas = marcadores(p), casa = celdas.reduce((s, { x, q }) => s + (x.dif > 0 ? q : 0), 0), fuera = celdas.reduce((s, { x, q }) => s + (x.dif < 0 ? q : 0), 0);
    const signo = casa >= fuera ? 1 : -1, [a, b] = p.est.goles;
    const vale = { normal: (x) => Math.abs(x.gf - a) <= 1.2 && Math.abs(x.gc - b) <= 1.2, cerrado: (x) => Math.abs(x.dif) <= 1, goleada: (x) => Math.abs(x.dif) >= 3, sorpresa: (x) => x.dif * signo < 0 }[A.tipo];
    const { x } = sortear(celdas.filter((c) => vale(c.x)), (c) => c.q), equipos = ["casa", "fuera"].map((l) => convocados(p, l)), sucesos = [];
    const minutoDeGol = () => 15 * sortear([0, 1, 2, 3, 4, 5], (i) => GOLES_CADA_15[i]) + 1 + Math.floor(15 * azar());
    [x.gf, x.gc].forEach((n, lado) => {
      for (let i = 0; i < n; i++) {
        const min = minutoDeGol(), suyos = equipos[lado].en(min).filter((y) => y.j.puesto !== "P"), rivales = equipos[1 - lado].en(min).filter((y) => y.j.puesto !== "P"), defensas = rivales.filter((y) => y.j.puesto === "D");
        if (azar() < PROPIA) { sucesos.push({ min, lado, tipo: "propia", quien: sortear(defensas.length ? defensas : rivales, () => 1)?.j }); continue; }
        const quien = sortear(suyos, (y) => y.gol)?.j, penalti = azar() < PENALTI, otros = suyos.filter((y) => y.j !== quien);
        sucesos.push({ min, lado, tipo: penalti ? "penalti" : "gol", quien, asiste: quien && !penalti && azar() < ASISTIDO ? sortear(otros, (y) => reparteAsistencia(p, y.j, quien, otros) / y.suele)?.j : undefined });
      }
    });
    const cuantas = sortear(conteos(p, "tarjetas"), (c) => c.q).x.tarjetas, corners = sortear(conteos(p, "corners"), (c) => c.q).x.corners;
    const vistas = new Set(), reparte = (campo) => (azar() < p.est[campo][0] / (p.est[campo][0] + p.est[campo][1]) ? 0 : 1), deCorners = [0, 0], deTarjetas = [0, 0];
    for (let i = 0; i < cuantas; i++) {
      const lado = reparte("tarjetas"), min = 1 + Math.floor(90 * azar() ** 0.65), quien = sortear(equipos[lado].en(min).filter((y) => !vistas.has(y.j)), (y) => y.pega)?.j;
      vistas.add(quien); deTarjetas[lado]++; sucesos.push({ min, lado, tipo: "tarjeta", quien });
    }
    for (let i = 0; i < corners; i++) deCorners[reparte("corners")]++;
    sucesos.sort((y, z) => y.min - z.min);
    const van = [0, 0];
    for (const s of sucesos) if (s.tipo !== "tarjeta") { van[s.lado]++; s.van = van.join("-"); }
    return { id: p.id, goles: [x.gf, x.gc], sucesos, corners: deCorners, tarjetas: deTarjetas, equipos };
  }

  /* ---------- pantalla ---------- */
  function reparto(p) {
    const cubos = [0, 0, 0, 0, 0];
    for (const { x, q } of marcadores(p)) cubos[x.dif >= 2 ? 0 : x.dif === 1 ? 1 : x.dif === 0 ? 2 : x.dif === -1 ? 3 : 4] += q;
    const s = cubos.reduce((a, b) => a + b, 0), [c, f] = [esc(equipo(p.casa.id).corto), esc(equipo(p.fuera.id).corto)], textos = [`${c} por 2 o más`, `${c} por 1`, "Empate", `${f} por 1`, `${f} por 2 o más`];
    return `<div class="reparto" aria-hidden="true">${cubos.map((x, i) => `<i class="r${4 - i}" style="flex-grow:${x / s}">${x / s >= 0.1 ? pct(x / s) : ""}</i>`).join("")}</div>
      <ul class="reparto-lista">${cubos.map((x, i) => `<li><i class="r${4 - i}"></i><span>${textos[i]}</span><b class="num">${pct(x / s)}</b></li>`).join("")}</ul>`;
  }
  function exactos(p) {
    const l = [...marcadores(p)].sort((a, b) => b.q - a.q).slice(0, 8), max = l[0].q, suma = (f) => pct(marcadores(p).reduce((s, { x, q }) => s + (f(x) ? q : 0), 0));
    return `<ul class="exactos">${l.map(({ x, q }) => `<li><b class="num">${x.gf}-${x.gc}</b><span><i class="${x.dif > 0 ? "r4" : x.dif < 0 ? "r0" : "r2"}" style="width:${q / max * 100}%"></i></span><span class="num">${pct(q)}</span></li>`).join("")}</ul>
      <div class="tres">${[["Más de 1,5 goles", (x) => x.total > 1.5], ["Más de 2,5 goles", (x) => x.total > 2.5], ["Marcan los dos", (x) => x.gf && x.gc]].map(([t, f]) => `<div><b class="num">${suma(f)}</b><small>${t}</small></div>`).join("")}</div>`;
  }
  function ejemplo(p) {
    if (hecho?.id !== p.id) return "";
    // Se comparan por número: tras una actualización, los jugadores del ejemplo ya no son los mismos objetos.
    const h = hecho, j = datos().porId.get(A.jugador), es = (x) => x?.id === A.jugador, nombre = (x) => `<b>${esc(x?.nombre ?? "Un jugador")}</b>`, suyo = (s) => es(s.quien) || es(s.asiste);
    const cumple = h.sucesos.some((s) => (A.mercado === "goles" ? es(s.quien) && ["gol", "penalti"].includes(s.tipo) : A.mercado === "asis" ? es(s.asiste) : es(s.quien) && s.tipo === "tarjeta"));
    const suyos = h.equipos.flatMap((x) => x.todos).find((x) => es(x.j)), veredicto = suyos ? VERBO[A.mercado][cumple ? 0 : 1] : "No jugó";
    const texto = (s) => s.tipo === "tarjeta" ? `🟨 ${nombre(s.quien)}` : s.tipo === "propia" ? `⚽ ${nombre(s.quien)}, en propia puerta` : `⚽ ${nombre(s.quien)}${s.tipo === "penalti" ? ", de penalti" : ""}${s.asiste ? ` · asiste ${esc(s.asiste.nombre)}` : ""}`;
    const linea = (s) => `<li class="${suyo(s) ? "mio" : ""}"><span class="num gris">${s.min}'</span>${escudo(p[s.lado ? "fuera" : "casa"].id)}<span>${texto(s)}</span><span class="num">${s.van ?? ""}</span></li>`;
    const parte = (t, l) => `<h3>${t}</h3>${l.length ? `<ol>${l.map(linea).join("")}</ol>` : '<p class="gris peque">Sin goles ni tarjetas.</p>'}`;
    return `<div class="marcador-sim ejemplo">${[0, 1].map((l) => { const id = p[l ? "fuera" : "casa"].id; return `<div>${escudo(id)}<span>${esc(equipo(id).corto)}</span><b class="num">${h.goles[l]}</b><small>${h.corners[l]} ${h.corners[l] === 1 ? "córner" : "córners"} · ${h.tarjetas[l]} ${h.tarjetas[l] === 1 ? "tarjeta" : "tarjetas"}</small></div>`; }).join("")}</div>
      ${j ? `<div class="sigue"><span class="foto escudo">${escudo(j.equipo)}</span><p>${nombre(j)} <span class="sello ${cumple ? "bien" : ""}">${cumple ? "✓ " : ""}${veredicto}</span>${suyos?.entra ? ` <span class="gris peque">Entró en el ${suyos.entra}'</span>` : suyos?.sale < 99 ? ` <span class="gris peque">Salió en el ${suyos.sale}'</span>` : ""}</p></div>` : ""}
      <div class="jugadas">${parte("Primera parte", h.sucesos.filter((s) => s.min <= 45))}${parte("Segunda parte", h.sucesos.filter((s) => s.min > 45))}
        <details><summary>Once y cambios de ejemplo</summary><div class="duo">${[0, 1].map((l) => `<p class="gris peque"><b>${esc(equipo(p[l ? "fuera" : "casa"].id).corto)}</b>: ${h.equipos[l].once.some((x) => x.j.puesto === "P") ? "" : "el portero suplente, "}${h.equipos[l].once.map((x) => esc(x.j.nombre)).join(", ")}.${h.equipos[l].cambios.length ? `<br><b>Entran</b>: ${h.equipos[l].cambios.map((x) => `${esc(x.j.nombre)} (${x.entra}', por ${esc(x.por.nombre)})`).join(", ")}.` : ""}</p>`).join("")}</div><p class="gris peque">Son los que más han jugado últimamente, no la alineación oficial.</p></details></div>`;
  }

  // El partido que se ve es siempre el de la dirección (…/simulador/liga/id). Sin él, el primero del día elegido.
  function pintar(id) {
    const pedido = id && datos().partidos.find((x) => x.id === id);
    if (id && !pedido) return false;
    if (pedido) ponerDia(pedido.fecha);
    const lista = datos().partidos.filter((p) => p.fecha === dia() && simulable(p)), p = pedido ? lista.find((x) => x === pedido) : lista[0];
    const cabeza = `<button class="volver" data-volver="#/futbol/partidos">‹ Volver</button>
      <div class="cabecera portada"><h1>Simulador</h1><p class="gris peque">Todos los marcadores posibles y partidos de ejemplo, con las bajas de cada equipo.</p></div>${ligas()}${dias()}`;
    const tira = !lista.length ? "" : `<div class="tira" role="group" aria-label="Partido">${lista.map((x) => `<button class="pildora" data-simf="partido" data-valor="${x.id}" data-foco="simf-${x.id}" ${pulsado(x === p)}>${cruce(x)}<small>${cuando(x)}</small></button>`).join("")}</div>`;
    A.id = p?.id;
    if (!p) { vista.innerHTML = `${cabeza}${tira}<p class="vacio">${pedido && !sinEmpezar(pedido) && lista.length ? "Ese partido ya ha empezado. Elige otro." : "Este día no quedan partidos por jugar que se puedan simular."}</p>`; return true; }
    if (!id) history.replaceState(null, "", rutaSim(p));
    const c = p.cuotas?.gana, juntas = c?.casa && c.empate && c.fuera ? 1 / c.casa + 1 / c.empate + 1 / c.fuera : 0, casa = (l) => `a ${n2(c[l])} (${pct(1 / c[l] / juntas)})`, q = [0, 0, 0], [a, b] = p.est.goles, lideres = goleadores([p], A.mercado).slice(0, 30);
    for (const { x, q: y } of marcadores(p)) q[x.dif > 0 ? 0 : x.dif === 0 ? 1 : 2] += y;
    if (!lideres.some((t) => t.j.id === A.jugador)) A.jugador = lideres[0]?.j.id ?? null;
    const t = lideres.find((x) => x.j.id === A.jugador), lado = (l, g, y) => `<div>${escudo(p[l].id)}<span>${esc(equipo(p[l].id).corto)}</span><b class="num">${n1(g)}</b><small>goles esperados<br>gana el ${pct(y)}</small></div>`;
    const elegibles = (l) => lideres.filter((x) => x.lado === l).map((x) => opcion(x.j.id, `${x.j.nombre}, ${pct(x.q)}`, A.jugador)).join("");
    vista.innerHTML = `${cabeza}${tira}
      <div class="simulador">
        <section class="panel"><div class="marcador-sim">${lado("casa", a, q[0])}${lado("fuera", b, q[2])}</div>
          <p class="gris peque centro">${juntas ? `La casa: ${esc(equipo(p.casa.id).corto)} ${casa("casa")}, empate ${casa("empate")}, ${esc(equipo(p.fuera.id).corto)} ${casa("fuera")}` : "La casa aún no ha publicado cuotas."}</p>${reparto(p)}</section>
        <section class="panel"><h2>Resultados más probables</h2>${exactos(p)}</section>
      </div>
      <section class="panel juega"><h2>Juega el partido</h2>
        ${lideres.length ? `<div class="juega-opciones">
          <label class="campo"><span>A quién sigues</span><select data-simf-campo="jugador" data-foco="simf-jugador"><optgroup label="${esc(equipo(p.casa.id).corto)}">${elegibles("casa")}</optgroup><optgroup label="${esc(equipo(p.fuera.id).corto)}">${elegibles("fuera")}</optgroup></select></label>
          <div class="campo"><span>Qué le miras</span><div class="segmento" role="group" aria-label="Qué le miras">${Object.entries(SIGUE).map(([m, x]) => `<button data-simf="mercado" data-valor="${m}" data-foco="simf-${m}" ${pulsado(m === A.mercado)}>${x}</button>`).join("")}</div></div>
        </div>
        ${t ? `<div class="sigue"><span class="foto escudo">${escudo(t.j.equipo)}</span><div><p><a href="${rutaJ(t.j, A.mercado)}"><b>${esc(t.j.nombre)}</b></a> ${etiquetaAusente(p, t.j)}</p><p>${SIGUE[A.mercado]} en el <b>${pct(t.q)}</b> de los partidos como este, si juega. Cuota justa: ${n2(1 / t.q)}.</p></div></div>` : ""}` : ""}
        <div class="juega-opciones">
          <div class="campo"><span>Cómo quieres el partido</span><div class="segmento" role="group" aria-label="Cómo quieres el partido">${Object.entries(TIPOS).map(([k, x]) => `<button data-simf="tipo" data-valor="${k}" data-foco="simf-${k}" ${pulsado(k === A.tipo)}>${x}</button>`).join("")}</div></div>
          <button class="boton jugar" data-simf="jugar" data-foco="simf-jugar">${hecho?.id === p.id ? "Jugar otro" : "Jugar el partido"}</button>
        </div>
        ${ejemplo(p)}</section>
      <p class="nota-sim"><a class="boton simular" href="${ruta(p)}">Ver el análisis de este partido</a></p>`;
    return true;
  }
  function clic(d) {
    if (!d.simf) return false;
    if (d.simf === "jugar") hecho = jugar(datos().partidos.find((p) => p.id === A.id));
    else if (d.simf === "partido") history.replaceState(null, "", rutaSim({ id: d.valor }));
    else A[d.simf] = d.valor;
    return true;
  }
  function cambio(t) {
    if (!t.dataset.simfCampo) return false;
    A.jugador = Number(t.value);
    return true;
  }
  return { pintar, clic, cambio };
}
