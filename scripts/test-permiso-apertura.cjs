/* ============================================================
   Verifica el camino de datos del permiso "Control de Apertura"
   para rectoria@uncsm.edu.ni:

     JWT → /api/me/permissions → modules[] → allowedModuleSet
           → canSeeControl (sidebar)

   node scripts/test-permiso-apertura.cjs
   ============================================================ */

const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const USER_ID = "65619E83-BAB6-4E8F-843F-B65A065565CA";

const env = fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
const JWT_SECRET = env.split(/\r?\n/).find((l) => l.startsWith("JWT_SECRET=")).split("=").slice(1).join("=");

// Rol real de la usuaria en BD: RoleKey = 'rectoria'
const token = jwt.sign(
  { userId: USER_ID, email: "rectoria@uncsm.edu.ni", role: "rectoria", mustChangePassword: false },
  JWT_SECRET,
  { expiresIn: "10m" }
);

async function main() {
  const res = await fetch(BASE + "/api/me/permissions", {
    headers: { cookie: `auth_token=${token}` },
    cache: "no-store",
  });

  const data = await res.json();

  console.log("status:", res.status);
  console.log("payload:", JSON.stringify(data, null, 2));

  const resultados = [];

  const modulos = Array.isArray(data.modules) ? data.modules : [];
  const allowedModuleSet = new Set(modulos.map((m) => Number(m.ModuleId)));

  // Lógica del sidebar (con y sin el fix)
  const esAdministrador = false;
  const allowAll = Boolean(data.allowAll);

  const antes = esAdministrador || allowAll || allowedModuleSet.has(5); // bug
  const despues = esAdministrador || allowAll || allowedModuleSet.has(8); // fix

  const check = (nombre, cond, detalle) =>
    resultados.push({ caso: nombre, resultado: cond ? "PASS" : "FAIL", detalle });

  check(
    "API devuelve los módulos con CanView=1",
    allowedModuleSet.has(3) && allowedModuleSet.has(8),
    `[${[...allowedModuleSet].join(", ")}]`
  );

  check("API no marca allowAll para rol no administrador", allowAll === false, `allowAll=${allowAll}`);

  check(
    "Lógica ANTES del fix: control NO aparecía (reproduce el bug)",
    antes === false,
    `has(5)=${allowedModuleSet.has(5)} → canSeeControl=${antes}`
  );

  check(
    "Lógica DESPUÉS del fix: control SÍ aparece",
    despues === true,
    `has(8)=${allowedModuleSet.has(8)} → canSeeControl=${despues}`
  );

  check(
    "Avisos NO se desregula (ella no tiene módulo 5)",
    !allowedModuleSet.has(5),
    `has(5)=${allowedModuleSet.has(5)}`
  );

  console.log("\n" + "=".repeat(70));
  console.table(resultados);

  const fallos = resultados.filter((r) => r.resultado !== "PASS");
  console.log(fallos.length === 0 ? "✅ TODAS LAS PRUEBAS PASARON" : `⚠️ ${fallos.length} fallas`);
  process.exit(fallos.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("Error del script:", e.message);
  process.exit(1);
});
