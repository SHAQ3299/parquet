// Gráfico de barras partido a partido frente a una línea. Admite valores negativos.
// datos: [{ v, ok?, cifra, rival, fecha, titulo, globo, partes? }] del más antiguo al más reciente. Con `partes`, la barra se divide en esos trozos, de abajo arriba.
// Todo el texto llega ya escapado.

export function dibujarBarras(caja, datos, linea, { textoLinea = "", alto = 270, signo = false } = {}) {
  const n = datos.length;
  const W = Math.max(270, caja.clientWidth), H = W < 480 ? Math.min(alto, 230) : alto;
  const izq = signo ? 32 : 26, der = textoLinea ? 38 : 8, arriba = 20, negativos = datos.some((d) => d.v < 0);
  const abajo = n > 10 ? 24 : negativos ? 56 : 40; // sitio para las cifras bajo las barras
  const vs = datos.map((d) => d.v);
  const techo = Math.max(linea, 0, ...vs), suelo = Math.min(linea, 0, ...vs);
  const paso = [1, 2, 5, 10, 20, 50].find((s) => (techo - suelo) / s <= 5) ?? 100;
  const max = Math.max(Math.ceil(techo / paso) * paso, suelo < 0 ? 0 : 1), min = Math.floor(suelo / paso) * paso;
  const y = (v) => arriba + (H - arriba - abajo) * ((max - v) / (max - min));
  const hueco = (W - izq - der) / n, ancho = Math.max(1.5, Math.min(24, hueco - 2));
  const cada = Math.ceil(n / Math.floor((W - izq - der) / 52));
  const conEtiqueta = (i) => hueco >= 42 || i % 2 === (n - 1) % 2;
  const marca = (v) => (signo && v > 0 ? `+${v}` : String(v).replace("-", "−"));
  let s = "", cifras = "";
  for (let v = min; v <= max; v += paso) {
    s += `<line class="${v ? "rejilla" : "base"}" x1="${izq}" x2="${W - der}" y1="${y(v)}" y2="${y(v)}"/><text x="${izq - 6}" y="${y(v) + 4}" text-anchor="end">${marca(v)}</text>`;
  }
  datos.forEach((d, i) => {
    const cx = izq + hueco * (i + 0.5), x = cx - ancho / 2, baja = d.v < 0;
    const largo = Math.max(Math.abs(y(0) - y(d.v)), 2), r = Math.min(4, ancho / 2, largo), dir = baja ? 1 : -1;
    const punta = y(0) + dir * largo;
    // "ok" manda cuando cumplir no equivale a pasar de la línea (por ejemplo, un empate).
    const bien = d.ok === undefined ? (d.v === linea ? null : d.v > linea) : d.ok;
    const color = bien == null ? "var(--eje)" : bien ? "var(--mas)" : "var(--menos)";
    // Trozos: el de arriba lleva las esquinas redondas de la barra; los demás, 2 px de separación.
    let debajo = 0;
    const trozos = d.partes && d.v > 0 ? d.partes.map((v, k) => {
      const ini = y(debajo), fin = y(debajo += v), ultimo = debajo === d.v && v > 0, alto = ini - fin - (ultimo ? 0 : 2);
      if (!v || alto <= 0) return "";
      const q = ultimo ? Math.min(r, alto) : 0;
      return `<path fill="${bien == null || !k ? color : `var(--${bien ? "mas" : "menos"}${k + 1})`}" d="M${x},${ini}V${ini - alto + q}q0,${-q} ${q},${-q}H${x + ancho - q}q${q},0 ${q},${q}V${ini}Z"/>`;
    }).join("") : "";
    s += `<g class="barra-g" data-i="${i}" tabindex="0" role="img" aria-label="${d.titulo}">
      <rect class="zona" x="${izq + hueco * i}" y="${arriba}" width="${hueco}" height="${H - arriba - abajo}"/>
      ${trozos || `<path fill="${color}" d="M${x},${y(0)}V${punta - dir * r}q0,${dir * r} ${r},${dir * r}H${x + ancho - r}q${r},0 ${r},${-dir * r}V${y(0)}Z"/>`}
      ${n <= 10 ? (conEtiqueta(i) ? `<text x="${cx}" y="${H - 22}" text-anchor="middle">${d.rival}</text><text x="${cx}" y="${H - 6}" text-anchor="middle">${d.fecha}</text>` : "")
        : (n - 1 - i) % cada === 0 ? `<text x="${cx}" y="${H - 6}" text-anchor="middle">${d.fecha}</text>` : ""}</g>`;
    if (n <= 10) cifras += `<text class="cifra" x="${cx}" y="${baja ? punta + 14 : punta - 5}" text-anchor="middle">${d.cifra}</text>`;
  });
  if (textoLinea) s += `<line class="ref" x1="${izq}" x2="${W - der}" y1="${y(linea)}" y2="${y(linea)}"/><text class="ref-texto" x="${W - der + 5}" y="${y(linea) + 4}">${textoLinea}</text>`;
  caja.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Valor en cada partido frente a la línea">${s}${cifras}</svg><div class="globo" hidden></div>`;
  const globo = caja.querySelector(".globo");
  const mostrar = (e) => {
    const g = e.target.closest?.(".barra-g");
    if (!g) return;
    const d = datos[g.dataset.i];
    globo.innerHTML = d.globo;
    globo.hidden = false;
    const medio = globo.offsetWidth / 2, x = izq + hueco * (Number(g.dataset.i) + 0.5);
    globo.style.left = `${Math.min(Math.max(x, medio), W - medio)}px`;
    globo.style.top = `${Math.max(y(Math.max(d.v, 0)) - globo.offsetHeight - 24, 10 - globo.offsetHeight)}px`;
  };
  caja.onpointerover = mostrar;
  caja.onclick = mostrar;
  caja.onfocusin = mostrar;
  caja.onpointerleave = () => { globo.hidden = true; };
}
