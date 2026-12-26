// Combinadas: varias apuestas juntas, que solo salen si se cumplen todas.
// Una "pata" es cada apuesta: { q: probabilidad, clave, cumplida: true, false o null si aún no se sabe, html… }.

const MINIMA = { pts: 9.5, reb: 3.5, ast: 2.5 }; // por debajo, la cuota sería casi nada
export const MERCADOS_COMBI = Object.keys(MINIMA);

// Línea segura: la más alta que el jugador ha superado en el 80 % de la temporada y en 8 de sus 10 últimos partidos
// (con "Más cuota", el 70 % y 7 de 10). Se suman 2 aciertos y 2 fallos para no fiarse de más.
// El tercer número es el tope: lo casi seguro no se usa, porque la casa no paga casi nada por ello.
// Medido en 2025-26 y 2026-27: 3 del mismo partido salen el 60 y el 65 % (decía 60 y 59); con más cuota, el 46 y el 50 % (decía 46).
const NIVELES = { segura: [0.8, 8, 0.87], cuota: [0.7, 7, 0.8] };
export function lineaSegura(valores, mercado, nivel) {
  const n = valores.length;
  if (n < 15) return null;
  const [parte, diez, tope] = NIVELES[nivel];
  const alta = (l, k) => [...l].sort((a, b) => b - a)[k - 1], ultimos = valores.slice(0, 10);
  const linea = Math.min(alta(valores, Math.ceil(parte * (n + 4) - 2 - 1e-9)), alta(ultimos, diez)) - 0.5;
  if (linea < MINIMA[mercado]) return null;
  const si = valores.filter((v) => v > linea).length;
  if ((si + 2) / (n + 4) > tope) return null;
  return { linea, si, n, q: (si + 2) / (n + 4), l10: ultimos.filter((v) => v > linea).length };
}

// Las mejores n, sin pasar de `por` con la misma clave (el mismo jugador o el mismo partido).
export function elegir(patas, n, clave, por = 1) {
  const veces = new Map(), jugadores = new Set(), lista = [];
  for (const x of [...patas].sort((a, b) => b.q - a.q || (b.l10 ?? 0) - (a.l10 ?? 0))) {
    const k = x[clave], v = veces.get(k) ?? 0;
    if (lista.length >= n) break;
    if (v >= por || (x.jugador && jugadores.has(x.jugador))) continue;
    veces.set(k, v + 1); jugadores.add(x.jugador); lista.push(x);
  }
  return lista;
}

export const conjunta = (patas) => patas.reduce((a, x) => a * x.q, 1);
// true si salió, false si falló alguna, null si todavía puede salir.
export const salio = (patas) => patas.some((x) => x.cumplida === false) ? false : patas.every((x) => x.cumplida) ? true : null;

export function crearCombinadas({ n1, n2, pct, pulsado }) {
  const A = { jug: 3, gan: 2, loca: 1, partido: 3, fut: 2, cuando: "jornada", nivel: "segura", ver: "dia", todos: 99 }; // tamaños elegidos
  const porciento = (q) => (q < 0.01 ? "&lt; 1 %" : pct(q));
  const cuota = (q) => (1 / q >= 100 ? Math.round(1 / q).toLocaleString("es-ES") : 1 / q >= 10 ? n1(1 / q) : n2(1 / q));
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
    <div class="num"><b>${pct(x.q)}</b><small>${x.base}</small></div></a>`;

  // patasDe(n) da las n mejores; `tamanos`, los que se pueden elegir; `previas(n)`, las mismas combinadas de días pasados.
  function tarjeta({ titulo, texto = "", campo, tamanos, patasDe, previas, vacio, cuales = "días" }) {
    const posibles = tamanos.filter(([v]) => ["loca", "todos"].includes(campo) || patasDe(v).length === v);
    if (!posibles.length || patasDe(posibles[0][0]).length < 2) return `<section class="panel combi"><h2>${titulo}</h2><p class="gris">${vacio}</p></section>`;
    const n = posibles.some(([v]) => v === A[campo]) ? A[campo] : posibles.at(-1)[0], patas = patasDe(n), q = conjunta(patas), fin = estado(patas);
    const antes = previas?.(n).map(salio).filter((x) => x != null) ?? [];
    const guardado = A[campo];
    A[campo] = n; // el botón marcado es el que se enseña, aunque hoy no haya tantas como elegiste
    const botones = posibles.length > 1 ? selector(campo, posibles, "Cuántas") : "";
    A[campo] = guardado;
    return `<section class="panel combi"><h2>${titulo}</h2>${texto ? `<p class="gris peque">${texto}</p>` : ""}${botones}
      <p class="combi-total"><b class="num">${porciento(q)}</b> <span>de que salga entera<br><span class="gris peque">${patas.length} apuestas · cuota justa ${cuota(q)}</span></span></p>${fin ? `<p>${fin}</p>` : ""}
      <div class="patas">${patas.map(fila).join("")}</div>
      ${antes.length ? `<p class="gris peque">Con este tamaño salió en ${antes.filter(Boolean).length} de los ${antes.length} ${cuales} anteriores que guardamos.</p>` : ""}</section>`;
  }
  const niveles = () => `<div class="tipo">${selector("nivel", [["segura", "Más segura"], ["cuota", "Más cuota"]], "Riesgo")}</div>`;
  function clic(d) {
    if (!d.combi) return false;
    A[d.combi] = ["cuando", "nivel", "ver"].includes(d.combi) ? d.valor : Number(d.valor);
    return true;
  }
  return { A, tarjeta, selector, niveles, clic, porciento, estado };
}
export const NOTA_COMBI = "La <b>cuota justa</b> es la que te dejaría en tablas: si Bet365 paga más, según nuestra estimación compensa; si paga menos, a la larga se pierde.";
