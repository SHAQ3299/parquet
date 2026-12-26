// Cálculos puros: no tocan la pantalla. Cada partido llega como objeto con los campos de COLUMNAS.

export const MERCADOS = {
  pts: { nombre: "Puntos", corto: "PTS", campos: ["pts"] },
  reb: { nombre: "Rebotes", corto: "REB", campos: ["reb"] },
  ast: { nombre: "Asistencias", corto: "AST", campos: ["ast"] },
  tri: { nombre: "Triples", corto: "3PT", campos: ["tri"] },
  pra: { nombre: "Puntos + rebotes + asistencias", corto: "P+R+A", campos: ["pts", "reb", "ast"] },
  pr: { nombre: "Puntos + rebotes", corto: "P+R", campos: ["pts", "reb"] },
  pa: { nombre: "Puntos + asistencias", corto: "P+A", campos: ["pts", "ast"] },
  ra: { nombre: "Rebotes + asistencias", corto: "R+A", campos: ["reb", "ast"] },
  rob: { nombre: "Robos", corto: "ROB", campos: ["rob"] },
  tap: { nombre: "Tapones", corto: "TAP", campos: ["tap"] },
  rt: { nombre: "Robos + tapones", corto: "R+T", campos: ["rob", "tap"] },
  dd: { nombre: "Dobles-dobles", corto: "DD", fija: 9.5 },
};

const CATEGORIAS = { pts: "pts", reb: "reb", ast: "ast", rob: "rob", tap: "tap" };
// Las cinco categorías del doble-doble, de mayor a menor.
export const categorias = (partido) => Object.keys(CATEGORIAS)
  .map((c) => [partido[c], CATEGORIAS[c]]).sort((a, b) => b[0] - a[0]);

// En "dd" el valor es su segunda mejor categoría: con 10 o más hay doble-doble (línea fija de 9,5).
export const valor = (partido, mercado) => mercado === "dd" ? categorias(partido)[1][0]
  : MERCADOS[mercado].campos.reduce((suma, c) => suma + partido[c], 0);

// Partidos seguidos cumpliendo, contando desde el más reciente, y la racha más larga.
export function seguidos(aciertosEnOrden) {
  const primero = aciertosEnOrden.indexOf(false);
  let larga = 0, n = 0;
  for (const si of aciertosEnOrden) { n = si ? n + 1 : 0; larga = Math.max(larga, n); }
  return { actual: primero < 0 ? aciertosEnOrden.length : primero, larga };
}

export const media = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export function mediana(v) {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

// Aciertos de un lado ("mas" | "menos"). Si el valor iguala la línea, la apuesta se devuelve y no cuenta.
export function aciertos(valores, linea, lado) {
  let si = 0, total = 0;
  for (const v of valores) {
    if (v === linea) continue;
    total++;
    if (lado === "mas" ? v > linea : v < linea) si++;
  }
  return { si, total, tasa: total ? si / total : null };
}

// Línea de referencia: la media línea (x,5) que más se acerca a repartir la temporada 50/50.
export function lineaEstimada(valores) {
  if (!valores.length) return null;
  const m = media(valores);
  let mejor = null;
  for (let l = 0.5; l <= Math.max(...valores) + 0.5; l++) {
    const desvio = Math.abs(aciertos(valores, l, "mas").tasa - 0.5);
    const lejos = Math.abs(l - m);
    if (!mejor || desvio < mejor.desvio - 1e-9 ||
        (Math.abs(desvio - mejor.desvio) < 1e-9 && lejos < mejor.lejos)) {
      mejor = { l, desvio, lejos };
    }
  }
  return mejor.l;
}

// Porcentaje de acierto a partir del cual una cuota decimal deja de perder dinero.
export const necesario = (cuota) => (cuota > 1 ? 1 / cuota : null);

// Si los partidos de la temporada (total, con `exitos` aciertos) se barajaran al azar,
// probabilidad de que entre n de ellos hubiera k aciertos o más (hipergeométrica).
export function probabilidadAzar(total, exitos, n, k) {
  const comb = (a, b) => {
    if (b < 0 || b > a) return 0;
    let r = 1;
    for (let i = 1; i <= b; i++) r = (r * (a - b + i)) / i;
    return r;
  };
  let suma = 0;
  for (let i = Math.max(k, 0); i <= Math.min(n, exitos); i++) {
    suma += comb(exitos, i) * comb(total - exitos, n - i);
  }
  return suma / comb(total, n);
}

export function filtrar(partidos, { sede = "todas", rival = "", minutos = 0 } = {}) {
  return partidos.filter((p) =>
    (sede === "todas" || (sede === "casa") === Boolean(p.casa)) &&
    (!rival || p.rival === rival) &&
    p.min >= minutos);
}
