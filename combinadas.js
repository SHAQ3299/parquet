// Combinadas: varias apuestas juntas, que solo salen si se cumplen todas.
// Una "pata" es cada apuesta: { q: probabilidad, clave, cumplida: true, false o null si aún no se sabe, html… }.

const MINIMA = { pts: 9.5, reb: 3.5, ast: 2.5 }; // por debajo, la cuota sería casi nada
export const MERCADOS_COMBI = Object.keys(MINIMA);

// Con cuotas reales (cuotas.py): la línea más alta que la casa paga entre estos dos números.
// Medido con 139 partidos de diciembre de 2026, 3 jugadores del mismo partido: salieron el 55 % a cuota 2,03 (segura)
// y el 46 % a 2,38 (más cuota). Elegir donde nuestra cuenta decía que la casa pagaba de más salió peor: acertaba la casa.
const PAGA = { segura: [1.22, 1.4], cuota: [1.3, 1.5] };
const ACIERTO = 0.97; // de cada cuota c se cumple un 0,97/c: el resto es lo que se queda la casa

// La casa no publica siempre todas las líneas. Las que faltan se deducen de la principal (error típico: 1 o 2 puntos).
const ANCHO = { pts: [3.5, 0.25], reb: [1.5, 0.25], ast: [1.5, 0.25] };
const normal = (z) => { // función de distribución normal, con error menor de 0,00001
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), c = Math.exp(-z * z / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))) / 2.506628275;
  return z > 0 ? 1 - c : c;
};
const alReves = (p) => { let a = -5, b = 5; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (normal(m) < p) a = m; else b = m; } return a; };
export function cuotaDe(linea, mercado, [principal, mas, menos, otras]) {
  if (linea === principal) return mas;
  if (otras[linea]) return otras[linea];
  const ancho = ANCHO[mercado][0] + ANCHO[mercado][1] * principal, centro = principal + ancho * alReves((1 / mas) / (1 / mas + 1 / menos));
  return 1 / Math.min((1 - normal((linea - centro) / ancho)) * 1.08, 0.985);
}
export function lineaConCuota(valores, mercado, casa, nivel) {
  const n = valores.length, [desde, hasta] = PAGA[nivel];
  if (n < 15) return null;
  for (let linea = casa[0] + 4; linea >= MINIMA[mercado]; linea--) {
    const cuota = cuotaDe(linea, mercado, casa);
    if (cuota < desde || cuota >= hasta) continue;
    const si = valores.filter((v) => v > linea).length, l10 = valores.slice(0, 10).filter((v) => v > linea).length;
    return si / n >= 0.5 && l10 >= 5 ? { linea, cuota, n, si, q: ACIERTO / cuota, l10 } : null; // al menos la mitad de las veces
  }
  return null;
}

// Sin cuotas todavía: la línea más alta que el jugador ha superado en el 70 % de la temporada y en 7 de sus 10 últimos
// partidos. Se suman 2 aciertos y 2 fallos para no fiarse de más, y lo casi seguro no se usa, porque no pagaría nada.
export function lineaSegura(valores, mercado) {
  const n = valores.length;
  if (n < 15) return null;
  const alta = (l, k) => [...l].sort((a, b) => b - a)[k - 1], ultimos = valores.slice(0, 10);
  const linea = Math.min(alta(valores, Math.ceil(0.7 * (n + 4) - 2 - 1e-9)), alta(ultimos, 7)) - 0.5;
  if (linea < MINIMA[mercado]) return null;
  const si = valores.filter((v) => v > linea).length;
  if ((si + 2) / (n + 4) > 0.8) return null;
  return { linea, si, n, q: (si + 2) / (n + 4), l10: ultimos.filter((v) => v > linea).length };
}
// Favorito según la casa: [lado, probabilidad sin su margen, cuota].
export function favoritoCasa(gana) {
  const l = Object.entries(gana ?? {}).filter(([, c]) => c), suma = l.reduce((s, [, c]) => s + 1 / c, 0);
  if (!gana?.casa || !gana?.fuera) return null;
  const [lado, cuota] = l.sort((a, b) => a[1] - b[1])[0];
  return { lado, cuota, q: 1 / cuota / suma };
}

// Las mejores n, sin pasar de `por` con la misma clave (el mismo jugador o el mismo partido). Primero, las que ya tienen cuota; después, según `orden`.
const PROBABLES = (a, b) => b.q - a.q || (b.l10 ?? 0) - (a.l10 ?? 0);
export function elegir(patas, n, clave, por = 1, orden = PROBABLES) {
  const veces = new Map(), jugadores = new Set(), lista = [];
  for (const x of [...patas].sort((a, b) => Boolean(b.cuota) - Boolean(a.cuota) || orden(a, b))) {
    const k = x[clave], v = veces.get(k) ?? 0;
    if (lista.length >= n) break;
    if (v >= por || (x.jugador && jugadores.has(x.jugador))) continue;
    veces.set(k, v + 1); jugadores.add(x.jugador); lista.push(x);
  }
  return lista;
}

// `factor`: cuánto más (o menos) coinciden dos apuestas del mismo partido que si no tuvieran que ver.
export const conjunta = (patas) => patas.reduce((a, x) => a * x.q, patas.factor ?? 1);
export const pagan = (patas) => (patas.every((x) => x.cuota) ? patas.reduce((a, x) => a * x.cuota, 1 / (patas.factor ?? 1)) : null); // null si falta alguna cuota
// «Combinadas aumentadas» de Bet365 (condiciones leídas el 27-12-2026): cuánto sube la ganancia, en %, según cuántas apuestas son.
// Cada una de un partido distinto, a 1,10 o más, y solo ganador o «marcan los dos». No vale con doble oportunidad, goles, córners, tarjetas ni jugadores.
const AUMENTO = [0, 0, 2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100];
export const aumento = (patas) => (patas.every((x) => x.aumenta && Math.round(x.cuota * 100) >= 110) && new Set(patas.map((x) => x.partido)).size === patas.length ? AUMENTO[Math.min(patas.length, 20)] : 0);
export const paganConAumento = (patas) => 1 + (pagan(patas) - 1) * (1 + aumento(patas) / 100);
// true si salió, false si falló alguna, null si todavía puede salir.
export const salio = (patas) => patas.some((x) => x.cumplida === false) ? false : patas.every((x) => x.cumplida) ? true : null;

export function crearCombinadas({ n1, n2, pct, pulsado }) {
  const A = { jug: 3, seg: 3, rac: 2, gan: 2, loca: 1, partido: 3, fut: 2, cuando: "queda", cuandoN: "queda", nivel: "segura", ver: "dia", todos: 99, liga: 3, juntas: 3, partidoF: 3, verF: "partido" }; // tamaños elegidos
  const porciento = (q) => (q < 0.01 ? "&lt; 1 %" : pct(q));
  const cuota = (c) => (c >= 100 ? Math.round(c).toLocaleString("es-ES") : c >= 10 ? n1(c) : n2(c));
  const selector = (campo, opciones, nombre) => `<div class="segmento" role="group" aria-label="${nombre}">${opciones.map(([v, t]) =>
    `<button data-combi="${campo}" data-valor="${v}" data-foco="co-${campo}-${v}" ${pulsado(String(A[campo]) === String(v))}>${t}</button>`).join("")}</div>`;

  function estado(patas) {
    const r = salio(patas), hechas = patas.filter((x) => x.cumplida != null), bien = hechas.filter((x) => x.cumplida).length;
    if (r) return '<span class="sello bien">✓ Salió entera</span>';
    if (r === false) return `<span class="sello">✕ No salió: ${bien} de ${patas.length} cumplidas${hechas.length < patas.length ? " por ahora" : ""}</span>`;
    return hechas.length ? `<span class="sello">Va bien: ${bien} de ${patas.length} cumplidas</span>` : "";
  }
  const fila = (x) => `<a class="pata ${x.cumplida ? "cumplida" : ""}" href="${x.enlace}">${x.imagen}
    <div><div class="nombre">${x.nombre}</div><div><span class="lado">${x.apuesta}</span></div><div class="gris peque">${x.detalle}</div>${x.cumplida == null ? "" : `<span class="sello ${x.cumplida ? "bien" : ""}">${x.cumplida ? "✓" : "✕"} ${x.hizo}</span>`}</div>
    <div class="num"><b>${x.cuota ? n2(x.cuota) : "–"}</b><small>${x.aprox ? "estimada<br>" : x.cuota ? "" : "sin cuota aún<br>"}${pct(x.q)}</small></div></a>`;

  // patasDe(n) da las n mejores; `tamanos`, los que se pueden elegir; `previas(n)`, las mismas combinadas de días pasados.
  function tarjeta({ titulo, texto = "", campo, tamanos, patasDe, previas, vacio, cuales = "días" }) {
    const posibles = tamanos.filter(([v]) => ["loca", "todos"].includes(campo) || v === 99 || patasDe(v).length === v);
    if (!posibles.length || patasDe(posibles[0][0]).length < 2) return `<section class="panel combi"><h2>${titulo}</h2><p class="gris">${vacio}</p></section>`;
    const n = posibles.some(([v]) => v === A[campo]) ? A[campo] : posibles.at(-1)[0], patas = patasDe(n), q = conjunta(patas), paga = pagan(patas), fin = estado(patas);
    const antes = (previas?.(n) ?? []).filter((l) => salio(l) != null), bien = antes.filter(salio);
    const sube = aumento(patas), saldo = (cobra) => bien.reduce((s, l) => s + cobra(l), 0) - antes.length, conCuotas = antes.every((l) => pagan(l) && !l.some((x) => x.aprox));
    const euros = (x) => (Math.abs(x) < 0.005 ? "te habrías quedado igual" : `habrías ${x > 0 ? "ganado" : "perdido"} ${n2(Math.abs(x))} €`);
    const guardado = A[campo];
    A[campo] = n; // el botón marcado es el que se enseña, aunque hoy no haya tantas como elegiste
    const botones = posibles.length > 1 ? selector(campo, posibles, "Cuántas") : "";
    A[campo] = guardado;
    return `<section class="panel combi"><h2>${titulo}</h2>${texto ? `<p class="gris peque">${texto}</p>` : ""}${botones}
      <p class="combi-total"><b class="num">${porciento(q)}</b> <span>de que salga entera<br><span class="gris peque">${patas.length} apuestas · ${paga ? `paga ${cuota(paga)} aprox.` : "aún faltan cuotas"}${sube ? `<br>Con el aumento de Bet365 (${n1(sube)}&nbsp;%),&nbsp;<b class="aumento">${cuota(paganConAumento(patas))}</b>` : ""}</span></span></p>${fin ? `<p>${fin}</p>` : ""}
      <div class="patas">${patas.map(fila).join("")}</div>
      ${antes.length ? `<p class="gris peque">Con este tamaño salió ${bien.length} de ${antes.length} ${antes.length === 1 ? "vez" : "veces"} en ${cuales} anteriores.${conCuotas ? ` Con 1 € en cada una, ${euros(saldo(pagan))}${bien.some(aumento) ? `; con el aumento, ${euros(saldo(paganConAumento))}` : ""}.` : ""}</p>` : ""}
      ${sube ? '<p class="gris peque">El aumento depende de que Bet365 lo ofrezca en tu cuenta.</p>' : ""}</section>`;
  }
  const niveles = () => `<div class="tipo">${selector("nivel", [["segura", "Más segura"], ["cuota", "Más cuota"]], "Riesgo")}</div>`;
  function clic(d) {
    if (!d.combi) return false;
    A[d.combi] = ["cuando", "cuandoN", "nivel", "ver", "verF"].includes(d.combi) ? d.valor : Number(d.valor);
    return true;
  }
  return { A, tarjeta, selector, niveles, clic, porciento, estado };
}
export const NOTA_COMBI = "Las cuotas son de <b>DraftKings</b>, que paga casi lo mismo que Bet365. Mira siempre la tuya antes de apostar. El porcentaje sale de ellas: a la larga, la casa se queda una parte.";
