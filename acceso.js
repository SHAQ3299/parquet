// De dónde salen los datos. En casa, del servidor del ordenador. En internet, de un archivo
// cifrado que solo se abre con la contraseña (ver publicar.py).

export const enInternet = document.documentElement.dataset.modo === "internet";

const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

// La clave ya calculada se guarda en este dispositivo sin poder exportarse; la contraseña, no.
function almacen(modo, accion) {
  return new Promise((bien, mal) => {
    const abrir = indexedDB.open("parquet", 1);
    abrir.onupgradeneeded = () => abrir.result.createObjectStore("claves");
    abrir.onerror = () => mal(abrir.error);
    abrir.onsuccess = () => {
      const base = abrir.result, t = base.transaction("claves", modo), r = accion(t.objectStore("claves"));
      t.oncomplete = () => { base.close(); bien(r.result); };
      t.onerror = t.onabort = () => { base.close(); mal(t.error); };
    };
  });
}
let abierta = null; // la de esta visita: vale aunque el navegador no deje guardarla
const recordar = (sal, clave) => { abierta = { sal, clave }; return almacen("readwrite", (s) => s.put(abierta, "actual")).catch(() => {}); };
const recordada = async (sal) => {
  abierta ??= await almacen("readonly", (s) => s.get("actual")).catch(() => null);
  return abierta?.sal === sal ? abierta.clave : null;
};

async function derivar(contrasena, sal, vueltas) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(contrasena), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: vueltas },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
}

async function descifrar(clave, p) {
  try {
    return await crypto.subtle.decrypt({ name: "AES-GCM", iv: p.iv, additionalData: p.cabecera }, clave, p.cuerpo);
  } catch { return null; } // contraseña incorrecta
}

function partes(bytes) {
  const marca = new TextDecoder().decode(bytes.subarray(0, 4));
  if (marca !== "PQ01") throw new Error("Formato de datos desconocido");
  return { cabecera: bytes.subarray(0, 24), sal: bytes.subarray(4, 20),
    vueltas: new DataView(bytes.buffer, bytes.byteOffset + 20, 4).getUint32(0),
    iv: bytes.subarray(24, 36), cuerpo: bytes.subarray(36) };
}

// Devuelve los datos, o null si aún no existen. pedirContrasena(fallo) enseña el formulario y espera.
export async function leerDatos(pedirContrasena, nombre = "nba") {
  if (!enInternet) {
    const r = await fetch(`datos/${nombre}.json`);
    return r.ok ? r.json() : null;
  }
  const r = await fetch(`datos/${nombre}.bin`, { cache: "no-cache" });
  if (r.status === 404 && nombre !== "nba") return null;
  if (!r.ok) throw new Error(`Datos no disponibles (${r.status})`);
  const p = partes(new Uint8Array(await r.arrayBuffer())), sal = hex(p.sal);
  let clave = await recordada(sal), claro = clave && await descifrar(clave, p), fallo = false;
  while (!claro) {
    clave = await derivar(await pedirContrasena(fallo), p.sal, p.vueltas);
    claro = await descifrar(clave, p);
    fallo = true;
    if (claro) await recordar(sal, clave);
  }
  return new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}
