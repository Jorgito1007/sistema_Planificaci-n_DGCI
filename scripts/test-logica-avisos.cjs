/* ============================================================
   Simulación del filtro de avisos: lógica VIEJA vs NUEVA
   con datos reales (FechaActualizacion = null).
   ============================================================ */

const avisoReal = {
  Id: 1,
  Titulo: "Actualizaciones.",
  FechaActualizacion: null, // ← como viene de la BD
};

// ---------- LÓGICA VIEJA (bug) ----------
function viejaGuardado(aviso) {
  // cerrarAviso: vistos[Id] = aviso.FechaActualizacion
  return { [aviso.Id]: aviso.FechaActualizacion };
}
function viejaFiltro(vistos, aviso) {
  const versionVista = vistos[aviso.Id];
  if (!versionVista) return true; // null → "nunca lo vio"
  return versionVista !== aviso.FechaActualizacion;
}

// ---------- LÓGICA NUEVA (fix) ----------
const VERSION_SIN_ACTUALIZAR = "sin-actualizacion";
function normalizar(valor) {
  if (valor === undefined || valor === null || valor === "") return VERSION_SIN_ACTUALIZAR;
  return String(valor);
}
function nuevoGuardado(aviso) {
  return { [aviso.Id]: normalizar(aviso.FechaActualizacion) };
}
function nuevoFiltro(vistos, aviso) {
  const versionVista = vistos[aviso.Id];
  if (versionVista === undefined) return true;
  return normalizar(versionVista) !== normalizar(aviso.FechaActualizacion);
}

// ---------- CASOS ----------
const casos = [];

// 1. Tras dar "Entendido" con FechaActualizacion null, el siguiente
//    poll (5s) NO debe volver a mostrarlo.
casos.push({
  nombre: "Tras 'Entendido' (FechaActualizacion null) → no reaparece",
  vieja: viejaFiltro(viejaGuardado(avisoReal), avisoReal),
  nueva: nuevoFiltro(nuevoGuardado(avisoReal), avisoReal),
  esperadoNuevo: false,
});

// 2. Usuario que NUNCA lo vio → sí debe mostrarse.
casos.push({
  nombre: "Nunca lo vio → sí se muestra",
  vieja: viejaFiltro({}, avisoReal),
  nueva: nuevoFiltro({}, avisoReal),
  esperadoNuevo: true,
});

// 3. Lo vio con guardado antiguo (null en storage, migración) → no reaparece.
casos.push({
  nombre: "Registro antiguo null en storage (migración) → no reaparece",
  vieja: viejaFiltro({ 1: null }, avisoReal),
  nueva: nuevoFiltro({ 1: null }, avisoReal),
  esperadoNuevo: false,
});

// 4. Lo vio y luego el admin EDITÓ el aviso → debe volver a mostrarse.
const avisoEditado = { ...avisoReal, FechaActualizacion: "2026-10-26 15:30:00" };
casos.push({
  nombre: "Editado después de verlo → vuelve a mostrarse",
  vieja: viejaFiltro(viejaGuardado(avisoReal), avisoEditado),
  nueva: nuevoFiltro(nuevoGuardado(avisoReal), avisoEditado),
  esperadoNuevo: true,
});

// 5. Ya visto con versión real y sin cambios → no reaparece.
const avisoVisto = { ...avisoReal, FechaActualizacion: "2026-10-26 15:30:00" };
casos.push({
  nombre: "Visto con versión real, sin cambios → no reaparece",
  vieja: viejaFiltro({ 1: "2026-10-26 15:30:00" }, avisoVisto),
  nueva: nuevoFiltro({ 1: "2026-10-26 15:30:00" }, avisoVisto),
  esperadoNuevo: false,
});

console.log("Caso".padEnd(60), "VIEJA", "NUEVA", "OK");
console.log("-".repeat(80));
let fallos = 0;
for (const c of casos) {
  const ok = c.nueva === c.esperadoNuevo;
  if (!ok) fallos++;
  console.log(
    c.nombre.padEnd(60),
    String(c.vieja).padEnd(6),
    String(c.nueva).padEnd(6),
    ok ? "PASS" : "FAIL"
  );
}
console.log("-".repeat(80));
console.log(fallos === 0 ? "✅ 5/5 PASS" : `❌ ${fallos} fallos`);
process.exit(fallos === 0 ? 0 : 1);
