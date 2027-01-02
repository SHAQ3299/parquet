// Motor del simulador: juega un partido de la NBA posesión a posesión con los minutos y promedios de cada jugador.
// Las constantes están ajustadas para que los partidos simulados se parezcan a los reales de la temporada 2026-27.
export const MERCADOS_SIM = ["pts", "reb", "ast", "tri", "pra"];
const LIGA = { t2: 0.545, t3: 0.355, tl: 0.78 };     // acierto medio, para no fiarse de quien ha tirado poco
const PESO = { t2: 60, t3: 90, tl: 30 };             // tiros «de propina» con ese acierto medio
const REBOTE_ATAQUE = 0.25, REBOTE_DE_NADIE = 0.13, ROBO = 0.57, FALTA_SIN_TIROS = 0.1;
const VAIVEN = 5.5;         // cuánto cambian los minutos de un jugador de un día a otro
const GOMA = 0.0042;        // el que va por detrás de lo esperado aprieta: sin esto saldrían demasiadas palizas
const DIA = 0.03;           // hay días en los que entra todo a los dos equipos, y días en los que nada
const DIA_EQUIPO = 0.053;   // y un equipo puede salir mejor o peor de lo que dice su estimación
const DIA_JUGADOR = 0.2;    // cada jugador tiene días en los que tira, rebotea o asiste más de lo suyo, y días en los que menos
const SOBRA = 0.991;        // lo que suman de más las prórrogas y los finales apretados
const ULTIMO_TIRO = 0.55;   // si pierde por 2 o 3 al final, muchas veces tiene un último tiro para empatar
// Medido con 1.409 partidos de dos temporadas, siempre con lo que se sabía antes de cada uno. «Vida»: partidos en los que lo de atrás pasa a contar la mitad.
const VIDA = { minutos: 7, tiros: 25, triples: 20 }, PARECIDO = { minutos: 2, tiros: 0.5 };
const DEL_EQUIPO = 0.8;     // canastas asistidas: cuenta más lo que asiste el equipo que la suma de lo que asisten los que juegan
const DE_LA_TABLA = 0.75;   // rebotes: cuenta más lo que cogen y permiten los equipos que los fallos que se esperan

const suma = (l, f) => l.reduce((s, x) => s + f(x), 0);

// Números al azar rápidos y repetibles: con la misma semilla sale el mismo partido.
export function azarDe(semilla) {
  let a = semilla >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  return r;
}

// Los partidos llegan del más reciente al más antiguo. `distinto` dice cuánto se diferencia cada uno del de hoy por quién jugaba en su equipo (0, igual).
const pesos = (distinto, vida, parecido) => distinto.map((d, i) => 0.5 ** (i / vida) * Math.exp(-parecido * d));

// Minutos que se esperan de un jugador: los de sus últimos partidos y, sobre todo, los que jugó con las mismas bajas que hoy.
export function minutosDe(actual, distinto) {
  const w = pesos(distinto, VIDA.minutos, PARECIDO.minutos), ultimos = actual.slice(0, 10);
  return (actual.reduce((s, p, i) => s + p.min * w[i], 0) + suma(ultimos, (p) => p.min) / ultimos.length) / (suma(w, (x) => x) + 1);
}

// Lo que hace un jugador por minuto. En lo que tira y asiste cuenta más lo reciente y lo jugado con las mismas bajas; los partidos de la temporada pasada, poco.
export function perfil(actual, anterior, distinto = actual.map(() => 0)) {
  const previa = actual.length >= 15 ? 0.1 : 0.5, antes = anterior.slice(0, 40);
  const sumas = (vida, parecido) => {
    const w = pesos(distinto, vida, parecido), k = actual.length / (suma(w, (x) => x) || 1);
    return (c) => actual.reduce((s, p, i) => s + p[c] * w[i] * k, 0) + antes.reduce((s, p) => s + p[c] * previa, 0);
  };
  const t = sumas(Infinity, 0), r = sumas(VIDA.tiros, PARECIDO.tiros), racha = sumas(VIDA.triples, 0), min = Math.max(t("min"), 1), minR = Math.max(r("min"), 1);
  return {
    i2: (r("tc_int") - r("tri_int")) / minR, i3: r("tri_int") / minR, viajes: r("tl_int") / 2 / minR, per: r("per") / minR, ast: r("ast") / minR, reb: t("reb") / min, rob: t("rob") / min, fal: t("fal") / min,
    t2: (t("tc") - t("tri") + LIGA.t2 * PESO.t2) / (t("tc_int") - t("tri_int") + PESO.t2), t3: (racha("tri") + LIGA.t3 * PESO.t3) / (racha("tri_int") + PESO.t3), tl: (t("tl") + LIGA.tl * PESO.tl) / (t("tl_int") + PESO.tl),
  };
}

// Reparte los 240 minutos. Si faltan jugadores, los titulares suben poco y los suplentes, mucho: nadie pasa de 39 por eso.
function repartir(min, habitual) {
  const s = suma(min, (x) => x) || 1;
  if (s >= 240) return min.map((x) => x * 240 / s);
  const hueco = min.map((x, i) => (x ? Math.max(0, Math.min(39, 12 + 0.9 * habitual[i].min) - x) : 0)), t = Math.min(1, (240 - s) / (suma(hueco, (x) => x) || 1));
  const r = min.map((x, i) => x + hueco[i] * t), queda = 240 / (suma(r, (x) => x) || 1);
  return queda > 1.0001 ? r.map((x) => x * queda) : r;
}

// jugadores: [{ min, juega (0 a 1), ...perfil }]. puntos: los que se esperan del equipo.
// segun: lo que cambia por el rival y por cómo juega el equipo: { dos y tres (cuánto más o menos se le tira al rival), asistidas (parte de sus canastas), asisten, rebotes }.
export function crearEquipo(jugadores, puntos, posesiones, segun = {}) {
  const { dos = 1, tres = 1, asistidas, asisten = 1, rebotes } = segun;
  const min = repartir(jugadores.map((j) => j.min * j.juega), jugadores), l = jugadores.map((j, i) => ({ ...j, i2: j.i2 * dos, i3: j.i3 * tres, previsto: min[i] }));
  const de = (c) => suma(l, (j) => j.previsto * j[c]);
  const total = de("i2") + de("i3") + de("viajes") + de("per");
  // Factor de acierto con el que, de media, el equipo anota lo esperado.
  const porPosesion = (k) => {
    let anota = 0, otra = 0;
    for (const j of l) {
      const w = j.previsto / total;
      anota += w * (j.i2 * 2 * j.t2 * k + j.i3 * 3 * j.t3 * k + j.viajes * 2 * j.tl);
      otra += w * REBOTE_ATAQUE * (j.i2 * (1 - j.t2 * k) + j.i3 * (1 - j.t3 * k) + j.viajes * (1 - j.tl));
    }
    return anota / (1 - otra);
  };
  let a = 0.6, b = 1.5;
  for (let i = 0; i < 30; i++) { const k = (a + b) / 2; if (porPosesion(k) * posesiones < puntos * SOBRA) a = k; else b = k; }
  const canastas = suma(l, (j) => j.previsto * (j.i2 * j.t2 + j.i3 * j.t3) * a) / total * posesiones / (1 - REBOTE_ATAQUE * 0.48), suyas = de("ast") / canastas;
  const falla = suma(l, (j) => j.previsto * (j.i2 * (1 - j.t2 * a) + j.i3 * (1 - j.t3 * a) + j.viajes * (1 - j.tl))) / total, turnos = posesiones / (1 - REBOTE_ATAQUE * falla);
  const asistencia = Math.min(0.92, (asistidas ? DEL_EQUIPO * asistidas + (1 - DEL_EQUIPO) * suyas : suyas) * asisten), asiste = de("ast");
  // Lo que se espera de cada uno, sin jugar el partido: casi lo mismo que la media de jugarlo 10.000 veces.
  for (const j of l) {
    const suyos = turnos * j.previsto / total / SOBRA, dos = suyos * j.i2 * j.t2 * a, tres = suyos * j.i3 * j.t3 * a;
    j.espera = { pts: 2 * dos + 3 * tres + suyos * j.viajes * 2 * j.tl, tri: tres, mete: dos + tres };
  }
  const metidas = suma(l, (j) => j.espera.mete);
  for (const j of l) j.espera.ast = asiste ? metidas * asistencia * j.previsto * j.ast / asiste : 0;
  repartirAsistencias(l);
  return { l, k: a, puntos, asistencia, fallos: turnos * falla, rebotes, atrapa: 1 - REBOTE_DE_NADIE };
}
// Nadie se asiste a sí mismo: sin compensarlo, a los que más tiran les saldrían menos asistencias de las que dan.
function repartirAsistencias(l) {
  const mete = l.map((j) => j.previsto * (j.i2 * j.t2 + j.i3 * j.t3)), toca = l.map((j) => j.previsto * j.ast), todas = suma(toca, (x) => x);
  if (!todas) return;
  let u = [...toca];
  for (let v = 0; v < 4; v++) {
    const U = suma(u, (x) => x), por = u.map((x, i) => mete[i] / Math.max(U - x, 1e-9)), P = suma(por, (x) => x), da = u.map((x, i) => x * (P - por[i])), D = suma(da, (x) => x);
    u = u.map((x, i) => x * (toca[i] / todas) / Math.max(da[i] / D, 1e-9));
  }
  l.forEach((j, i) => { if (j.previsto) j.ast = u[i] / j.previsto; });
}
// Cuántos de los fallos acaban en rebote de alguien, para que cada equipo coja los que se esperan de él contra ese rival.
export function enfrentar(casa, fuera) {
  for (const [yo, otro] of [[casa, fuera], [fuera, casa]]) {
    const hay = (1 - REBOTE_ATAQUE) * otro.fallos + REBOTE_ATAQUE * yo.fallos;
    if (yo.rebotes && hay) yo.atrapa = Math.min(1, DE_LA_TABLA * yo.rebotes / hay + (1 - DE_LA_TABLA) * (1 - REBOTE_DE_NADIE));
    const cogen = suma(yo.l, (j) => j.previsto * j.reb) || 1;
    for (const j of yo.l) { j.espera.reb = yo.atrapa * hay * j.previsto * j.reb / cogen / SOBRA; j.espera.pra = j.espera.pts + j.espera.reb + j.espera.ast; }
  }
  return [casa, fuera];
}

const NADA = () => {};
// Juega un partido. Devuelve puntos, cuartos y las estadísticas de cada uno: [pts, reb, ast, tri, fal, min].
export function jugar(casa, fuera, posesiones, azar, contar = NADA) {
  const equipos = [casa, fuera], dia = 1 + DIA * azar.normal();
  const estado = equipos.map((e) => {
    const min = repartir(e.l.map((j) => (j.juega < 1 && azar() > j.juega ? 0 : Math.max(0, j.min + VAIVEN * azar.normal() * Math.min(1, j.min / 12)))), e.l);
    const suDia = () => Math.max(0.3, 1 + DIA_JUGADOR * azar.normal()), pesos = (f, dia = () => 1) => { let s = 0; const t = e.l.map((j, i) => (s += min[i] * f(j) * dia())); return { t, s }; };
    return { e, min, n: e.l.map(() => [0, 0, 0, 0, 0, 0]), puntos: 0, cuartos: [],
      usa: pesos((j) => j.i2 + j.i3 + j.viajes + j.per, suDia), reb: pesos((j) => j.reb, suDia), ast: pesos((j) => j.ast, suDia), rob: pesos((j) => j.rob), fal: pesos((j) => j.fal) };
  });
  const elegir = ({ t, s }) => { const x = azar() * s; let i = 0; while (i < t.length - 1 && t[i] <= x) i++; return i; };
  const suyo = equipos.map(() => dia + DIA_EQUIPO * azar.normal());
  const previsto = casa.puntos * suyo[0] - fuera.puntos * suyo[1];
  let parte = 0, avance = 0, reloj = 0; // reloj: segundos que quedan de la parte
  const suceso = (yo, x) => contar({ ...x, lado: estado.indexOf(yo), parte, reloj, casa: estado[0].puntos, fuera: estado[1].puntos });

  function encesta(yo, i, valor) {
    const n = yo.n[i];
    n[0] += valor; yo.puntos += valor; if (valor === 3) n[3]++;
    let quien = -1;
    if (azar() < yo.e.asistencia) { for (let v = 0; v < 4 && (quien < 0 || quien === i); v++) quien = elegir(yo.ast); if (quien === i) quien = -1; else yo.n[quien][2]++; }
    suceso(yo, { tipo: valor === 3 ? "triple" : "dos", i, asiste: quien });
  }
  // true si el que atacaba recupera el balón
  function rebote(yo, otro) {
    const ataque = azar() < REBOTE_ATAQUE, de = ataque ? yo : otro;
    if (azar() < de.e.atrapa) de.n[elegir(de.reb)][1]++;
    return ataque;
  }
  function falta(x) { for (let v = 0; v < 8; v++) { const n = x.n[elegir(x.fal)]; if (n[4] < 6) { n[4]++; return; } } } // con seis, eliminado
  function posesion(yo, otro, signo) {
    const lejos = (estado[0].puntos - estado[1].puntos - previsto * avance) * signo;
    const k = yo.e.k * suyo[signo > 0 ? 0 : 1] * Math.max(0.7, Math.min(1.3, 1 - GOMA * lejos));
    if (azar() < FALTA_SIN_TIROS) falta(otro);
    for (let v = 0; v < 6; v++) {
      const i = elegir(yo.usa), j = yo.e.l[i];
      let x = azar() * (j.i2 + j.i3 + j.viajes + j.per);
      if ((x -= j.i2) < 0) {
        if (azar() < j.t2 * k) return encesta(yo, i, 2);
      } else if ((x -= j.i3) < 0) {
        if (azar() < j.t3 * k) return encesta(yo, i, 3);
      } else if ((x -= j.viajes) < 0) {
        falta(otro);
        const uno = azar() < j.tl, dos = azar() < j.tl, van = uno + dos;
        yo.n[i][0] += van; yo.puntos += van;
        if (van) suceso(yo, { tipo: "libres", i, van });
        if (dos) return;
      } else { suceso(yo, { tipo: "perdida", i, roba: azar() < ROBO ? elegir(otro.rob) : -1 }); return; }
      if (!rebote(yo, otro)) return;
    }
  }
  function tramo(n) {
    const antes = estado.map((x) => x.puntos), saca = azar() < 0.5 ? 0 : 1;
    for (let i = 0; i < n; i++) for (const lado of [saca, 1 - saca]) { reloj = (parte < 4 ? 720 : 300) * (1 - (i + (lado === saca ? 0.45 : 0.95)) / n); posesion(estado[lado], estado[1 - lado], lado ? -1 : 1); avance = Math.min(1, avance + 0.5 / posesiones); }
    return () => estado.forEach((x, i) => x.cuartos.push(x.puntos - antes[i]));
  }
  function ultimoTiro() {
    const dif = estado[0].puntos - estado[1].puntos, falta = Math.abs(dif);
    if ((falta !== 2 && falta !== 3) || azar() > ULTIMO_TIRO) return;
    reloj = 1;
    const yo = estado[dif > 0 ? 1 : 0], i = elegir(yo.usa), j = yo.e.l[i];
    if (azar() < (falta === 2 ? j.t2 * 0.8 : j.t3 * 0.8)) encesta(yo, i, falta);
  }
  const entero = (x) => Math.floor(x + azar()); // 24,7 posesiones son 25 siete veces de cada diez y 24 las otras tres
  for (; parte < 4; parte++) { const cierra = tramo(entero(posesiones / 4)); if (parte === 3) ultimoTiro(); cierra(); }
  while (estado[0].puntos === estado[1].puntos) {
    const cierra = tramo(entero(posesiones * 5 / 48)); ultimoTiro(); cierra(); parte++;
    for (const x of estado) x.min = x.min.map((m) => (m ? m * (1 + 5 / 48) : 0));
  }
  for (const x of estado) x.n.forEach((n, i) => { n[5] = x.min[i]; });
  return { puntos: estado.map((x) => x.puntos), cuartos: estado.map((x) => x.cuartos), jugadores: estado.map((x) => x.n), prorrogas: parte - 4 };
}

// Muchos partidos seguidos, por tandas para no congelar la pantalla. Cuenta por cuánto acaba y qué hace cada jugador.
export async function simular(casa, fuera, posesiones, veces, semilla, avisar = NADA) {
  const azar = azarDe(semilla), margen = new Map(), r = { veces, gana: 0, prorroga: 0, puntos: [0, 0], margen, jugadores: [casa, fuera].map((e) => e.l.map(() => ({ juega: 0, cuenta: Object.fromEntries(MERCADOS_SIM.map((m) => [m, new Uint16Array(110)])) }))) };
  for (let v = 0; v < veces; v++) {
    const p = jugar(casa, fuera, posesiones, azar), dif = p.puntos[0] - p.puntos[1];
    margen.set(dif, (margen.get(dif) ?? 0) + 1);
    if (dif > 0) r.gana++;
    if (p.prorrogas) r.prorroga++;
    for (const lado of [0, 1]) {
      r.puntos[lado] += p.puntos[lado];
      p.jugadores[lado].forEach((n, i) => {
        if (!n[5]) return;
        const x = r.jugadores[lado][i];
        x.juega++;
        x.cuenta.pts[Math.min(n[0], 109)]++; x.cuenta.reb[n[1]]++; x.cuenta.ast[n[2]]++; x.cuenta.tri[n[3]]++; x.cuenta.pra[Math.min(n[0] + n[1] + n[2], 109)]++;
      });
    }
    if (v % 1000 === 999) { avisar((v + 1) / veces); await new Promise((s) => setTimeout(s)); }
  }
  r.puntos = r.puntos.map((x) => x / veces);
  return r;
}
export const supera = (cuenta, linea) => { let si = 0, total = 0; cuenta.forEach((n, v) => { if (v === linea) return; total += n; if (v > linea) si += n; }); return total ? si / total : null; };
export const mediaDe = (cuenta) => { let s = 0, t = 0; cuenta.forEach((n, v) => { s += n * v; t += n; }); return t ? s / t : 0; };
