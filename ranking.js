// Los 30 equipos: cuánto permite y cuánto hace cada uno en cada estadística.
import { MERCADOS, media } from "./calculo.js?v=79cd046f38";

const COLUMNAS = [["Por partido", "Por partido"], ["Últ. 10", "Últimos 10"], ["Por 100 pos.", "Por cada 100 posesiones"]];

export function crearRanking({ datos, esc, n1, pulsado, logo, diaCorto, pendiente, vista }) {
  const A = { que: "permite", m: "reb", por: 0, solo: false };

  function pintar() {
    const D = datos(), equipos = Object.entries(D.equipos).filter(([, e]) => e[A.que]), dato = (e, i = A.por) => e[A.que][A.m][i];
    const cabecera = `<button class="volver" data-volver="#/partidos">‹ Volver</button><div class="cabecera portada"><h1>Equipos</h1><p class="gris">Cuánto permite cada uno a sus rivales y cuánto hace.</p></div>`;
    if (!equipos.length) { vista.innerHTML = `${cabecera}<p class="vacio">Todavía no hay datos de los equipos.</p>`; return; }
    // El próximo día con partidos: hoy, casi siempre.
    const dia = D.partidos.find(pendiente)?.fecha, esHoy = dia <= new Date().toLocaleDateString("sv"), proximo = (tri) => D.partidos.find((p) => pendiente(p) && (p.casa.tri === tri || p.fuera.tri === tri));
    const medias = COLUMNAS.map((_, i) => media(equipos.map(([, e]) => dato(e, i)))), nombre = MERCADOS[A.m].nombre.toLowerCase();
    const filas = equipos.sort((a, b) => dato(b[1]) - dato(a[1])).map(([tri, e], i) => {
      const p = proximo(tri), hoy = p?.fecha === dia, rival = p && D.equipos[p.casa.tri === tri ? p.fuera.tri : p.casa.tri].corto;
      if (A.solo && !hoy) return "";
      const x = dato(e) / medias[A.por] - 1, celda = (k) => (k === A.por ? `<td class="clave">${n1(dato(e, k))}<small class="gris">${x < 0 ? "−" : "+"}${Math.round(Math.abs(x) * 100)} %</small></td>` : `<td>${n1(dato(e, k))}</td>`);
      return `<tr class="${hoy ? "hoy" : ""}"><td><a class="equipo-r" ${p ? `href="#/partido/${p.id}"` : ""}><span class="num gris">${i + 1}</span>${logo(tri)}<span>${esc(e.corto)}<small class="gris">${p ? `${hoy && esHoy ? "hoy" : diaCorto(p.fecha)} ${p.casa.tri === tri ? "vs" : "en"} ${esc(rival)}` : "Sin partido estos días"}</small></span></a></td>${COLUMNAS.map((_, k) => celda(k)).join("")}</tr>`;
    }).join("");
    vista.innerHTML = `${cabecera}
      <div class="tira" role="group" aria-label="Estadística">${Object.entries(MERCADOS).map(([k, x]) => `<button class="pildora" data-rank-m="${k}" data-foco="ra-${k}" title="${x.nombre}" ${pulsado(k === A.m)}>${x.corto}</button>`).join("")}</div>
      <div class="opciones-r"><div class="segmento" role="group" aria-label="Qué mirar">${[["permite", "Permite"], ["hace", "Hace"]].map(([k, t]) => `<button data-rank-que="${k}" data-foco="rq-${k}" ${pulsado(k === A.que)}>${t}</button>`).join("")}</div>
        <div class="segmento" role="group" aria-label="Qué equipos">${[["", "Los 30"], ["1", esHoy ? "Juegan hoy" : "Próximos"]].map(([k, t]) => `<button data-rank-solo="${k}" data-foco="rs-${k}" ${pulsado(Boolean(k) === A.solo)}>${t}</button>`).join("")}</div></div>
      <section class="panel ranking"><h2>Quién ${A.que === "permite" ? "permite" : "hace"} más ${nombre}</h2>
        <div class="tabla"><table><thead><tr><th>Equipo</th>${COLUMNAS.map(([t, largo], i) => `<th><button data-rank-por="${i}" data-foco="rp-${i}" title="Ordenar: ${largo.toLowerCase()}" ${pulsado(i === A.por)}>${t}</button></th>`).join("")}</tr></thead><tbody>${filas}</tbody></table></div></section>
      <p class="gris peque nota-r">El % compara con la media de la liga (${n1(medias[A.por])}). Toca una columna para ordenar; por 100 posesiones no cuenta si el equipo juega rápido o lento.${A.que === "permite" ? " Medido en dos temporadas con puntos, rebotes, asistencias y triples: contra los 5 que más permiten, un jugador hace un 5 % más de lo suyo; contra los 5 que menos, un 5 % menos. Por puestos casi todo es suerte, así que no los separamos." : ""}</p>`;
  }
  function clic(d) {
    if (d.rankM) A.m = d.rankM; else if (d.rankQue) A.que = d.rankQue; else if ("rankSolo" in d) A.solo = Boolean(d.rankSolo); else if (d.rankPor) A.por = Number(d.rankPor); else return false;
    return true;
  }
  return { A, pintar, clic };
}
