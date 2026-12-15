/* ============================================================
   Pruebas de "Contraseña temporal"
   (Permisos de usuario -> Acciones -> botón Timer)

   Cubre:
     POST /api/admin/users/[id]/temp-password
     POST /api/admin/users/[id]/reset-password (refactor de
           la plantilla de correo a lib/reset-password-email.ts)

   Crea un usuario de prueba en dbo.Usuarios_Dgci, lo usa y lo
   elimina al final (no toca usuarios reales).

   node scripts/test-password-temporal.cjs
   ============================================================ */

const fs = require("fs");
const path = require("path");
const sql = require("mssql");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const BASE = process.env.BASE_URL || "http://localhost:3000";

const env = fs.readFileSync(
  path.join(__dirname, "..", ".env.local"),
  "utf8"
);

function getVar(clave) {
  const linea = env
    .split(/\r?\n/)
    .find((l) => l.startsWith(clave + "="));

  if (!linea) throw new Error("Falta " + clave + " en .env.local");

  return linea.split("=").slice(1).join("=");
}

const CS = getVar("SQLSERVER_CONNECTION_STRING");
const JWT_SECRET = getVar("JWT_SECRET");

// Usuario de prueba (GUID fijo para poder limpiar restos)
const TEST_ID = "3f7a9c11-22b4-4d5e-9a61-0c2d4e5f6a77";
const TEST_EMAIL = "prueba.temporal@uncsm.edu.ni";

const ADMIN_ID = "A71305E2-51DC-4530-88F2-B941459F8A76";
const ADMIN_EMAIL = "jorge.leiva@uncsm.edu.ni";

const RECT_ID = "65619E83-BAB6-4E8F-843F-B65A065565CA";
const RECT_EMAIL = "rectoria@uncsm.edu.ni";

const resultados = [];

function check(nombre, cond, detalle) {
  resultados.push({
    caso: nombre,
    resultado: cond ? "PASS" : "FAIL",
    detalle: String(detalle ?? "").slice(0, 70),
  });
}

function token(userId, email, role) {
  return jwt.sign(
    { userId, email, role, mustChangePassword: false },
    JWT_SECRET,
    { expiresIn: "15m" }
  );
}

const adminTok = token(ADMIN_ID, ADMIN_EMAIL, "administrador");
const rectTok = token(RECT_ID, RECT_EMAIL, "rectoria");

async function post(ruta, tok, body) {
  const res = await fetch(BASE + ruta, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(tok ? { cookie: `auth_token=${tok}` } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });

  let data = null;

  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { status: res.status, data };
}

async function leerHash(pool) {
  const r = await pool
    .request()
    .input("UserId", sql.UniqueIdentifier, TEST_ID)
    .query(
      `SELECT PasswordHash, MustChangePassword, Email
       FROM dbo.Usuarios_Dgci WHERE UserId = @UserId`
    );

  return r.recordset[0] || null;
}

async function main() {
  const pool = await sql.connect(CS);

  // --------------------------------------------------------
  // Preparar usuario de prueba
  // --------------------------------------------------------
  await pool
    .request()
    .input("UserId", sql.UniqueIdentifier, TEST_ID)
    .query(
      "DELETE FROM dbo.Usuarios_Dgci WHERE UserId = @UserId"
    );

  const hashInicial = bcrypt.hashSync("Original123!", 10);

  await pool
    .request()
    .input("UserId", sql.UniqueIdentifier, TEST_ID)
    .input("Email", sql.NVarChar(255), TEST_EMAIL)
    .input("FullName", sql.NVarChar(255), "Prueba Contrasena Temporal")
    .input("PasswordHash", sql.NVarChar(255), hashInicial)
    .input("Cargo", sql.NVarChar(100), "prueba")
    .query(`
      INSERT INTO dbo.Usuarios_Dgci
        (UserId, Email, FullName, PasswordHash,
         MustChangePassword, Cargo, IsActive, CreatedAt, UpdatedAt)
      VALUES
        (@UserId, @Email, @FullName, @PasswordHash,
         0, @Cargo, 1, SYSDATETIME(), SYSDATETIME());
    `);

  const R = "/api/admin/users/" + TEST_ID + "/temp-password";

  try {
    // ======================================================
    // T1 - sin autenticación
    // ======================================================
    let r = await post(R, null, {});
    check(
      "T1 Sin cookie -> 401",
      r.status === 401,
      `status=${r.status}`
    );

    // ======================================================
    // T2 - autenticado pero NO administrador
    // ======================================================
    r = await post(R, rectTok, {});
    check(
      "T2 Rol rectoria -> 403",
      r.status === 403,
      `status=${r.status}`
    );

    // ======================================================
    // T3 - GUID mal formado
    // ======================================================
    r = await post("/api/admin/users/no-es-guid/temp-password", adminTok, {});
    check(
      "T3 GUID invalido -> 400",
      r.status === 400,
      `status=${r.status}`
    );

    // ======================================================
    // T4 - usuario inexistente
    // ======================================================
    r = await post(
      "/api/admin/users/00000000-0000-0000-0000-000000000001/temp-password",
      adminTok,
      {}
    );
    check(
      "T4 Usuario inexistente -> 404",
      r.status === 404,
      `status=${r.status}`
    );

    // ======================================================
    // T5 - contraseña demasiado corta
    // ======================================================
    r = await post(R, adminTok, { password: "abc" });
    check(
      "T5 Password corta -> 400",
      r.status === 400 && /8 caracteres/.test(r.data?.error || ""),
      `status=${r.status} ${r.data?.error || ""}`
    );

    // ======================================================
    // T6 - sin número
    // ======================================================
    r = await post(R, adminTok, { password: "SolamenteLetras" });
    check(
      "T6 Sin numero -> 400",
      r.status === 400 && /n[uú]mero/.test(r.data?.error || ""),
      `status=${r.status} ${r.data?.error || ""}`
    );

    // ======================================================
    // T7 - con espacios
    // ======================================================
    r = await post(R, adminTok, { password: "Clave 1234" });
    check(
      "T7 Con espacio -> 400",
      r.status === 400 && /espacios/.test(r.data?.error || ""),
      `status=${r.status} ${r.data?.error || ""}`
    );

    // ======================================================
    // T8 - generar automática (sin password en el body)
    // ======================================================
    r = await post(R, adminTok, {});
    const generada = r.data?.temporaryPassword || "";

    check(
      "T8 Genera automatica -> 200",
      r.status === 200 && r.data?.ok === true,
      `status=${r.status}`
    );

    check(
      "T8b Longitud 12 con letra/numero/simbolo",
      generada.length === 12 &&
        /[A-Za-z]/.test(generada) &&
        /[0-9]/.test(generada) &&
        /[^A-Za-z0-9]/.test(generada),
      generada
    );

    // ======================================================
    // T9 - quedó guardada en dbo.Usuarios_Dgci
    // ======================================================
    let fila = await leerHash(pool);

    check(
      "T9 Hash coincide con bcrypt",
      !!fila && bcrypt.compareSync(generada, fila.PasswordHash),
      fila ? "compare ok" : "sin fila"
    );

    check(
      "T9b MustChangePassword = 1",
      !!fila && (fila.MustChangePassword === true || fila.MustChangePassword === 1),
      String(fila?.MustChangePassword)
    );

    check(
      "T9c NO se guardó el texto plano",
      !!fila && !String(fila.PasswordHash).includes(generada),
      String(fila?.PasswordHash).slice(0, 20) + "..."
    );

    // ======================================================
    // T10 - el admin escribe la suya
    // ======================================================
    r = await post(R, adminTok, { password: "Temporal2026" });

    check(
      "T10 Password elegida -> 200 y se devuelve igual",
      r.status === 200 && r.data?.temporaryPassword === "Temporal2026",
      `status=${r.status} ${r.data?.temporaryPassword || ""}`
    );

    fila = await leerHash(pool);

    check(
      "T10b Hash coincide con 'Temporal2026'",
      !!fila && bcrypt.compareSync("Temporal2026", fila.PasswordHash),
      "compare ok"
    );

    // ======================================================
    // T11 - la contraseña anterior ya NO sirve
    // ======================================================
    check(
      "T11 Password generada anterior queda invalidada",
      !!fila && !bcrypt.compareSync(generada, fila.PasswordHash),
      "ya no compara"
    );

    // ======================================================
    // T12 - enviar correo (Email vacio para no enviar nada real)
    //        valida que la plantilla compartida se ejecute.
    // ======================================================
    await pool
      .request()
      .input("UserId", sql.UniqueIdentifier, TEST_ID)
      .query(
        "UPDATE dbo.Usuarios_Dgci SET Email = '' WHERE UserId = @UserId"
      );

    r = await post(R, adminTok, { sendEmail: true });

    check(
      "T12 sendEmail con destinatario vacio -> 200 + warning",
      r.status === 200 &&
        r.data?.ok === true &&
        r.data?.emailSent === false &&
        !!r.data?.warning,
      `status=${r.status} sent=${r.data?.emailSent} warn=${r.data?.warning}`
    );

    check(
      "T12b Devuelve la contrasena en texto plano",
      typeof r.data?.temporaryPassword === "string" &&
        r.data.temporaryPassword.length >= 8,
      r.data?.temporaryPassword
    );

    // ======================================================
    // T13 - reset-password (misma plantilla refactorizada)
    // ======================================================
    const rr = await fetch(
      BASE + "/api/admin/users/" + TEST_ID + "/reset-password",
      {
        method: "POST",
        headers: { cookie: `auth_token=${adminTok}` },
      }
    );

    let rd = null;
    try {
      rd = await rr.json();
    } catch {
      rd = null;
    }

    check(
      "T13 reset-password sigue funcionando (plantilla movida)",
      rr.status === 200 && rd?.ok === true,
      `status=${rr.status} emailSent=${rd?.emailSent}`
    );

    fila = await leerHash(pool);

    check(
      "T13b reset-password tambien deja MustChangePassword=1",
      !!fila && (fila.MustChangePassword === true || fila.MustChangePassword === 1),
      String(fila?.MustChangePassword)
    );
  } finally {
    // -----------------------------------------------------
    // Limpieza: eliminar el usuario de prueba
    // -----------------------------------------------------
    await pool
      .request()
      .input("UserId", sql.UniqueIdentifier, TEST_ID)
      .query(
        "DELETE FROM dbo.Usuarios_Dgci WHERE UserId = @UserId"
      );

    await pool.close();
  }

  console.log("");
  console.table(resultados);

  const fallos = resultados.filter((x) => x.resultado !== "PASS");

  console.log(
    fallos.length === 0
      ? `TODAS LAS PRUEBAS PASARON (${resultados.length}/${resultados.length})`
      : `${fallos.length} FALLAS de ${resultados.length}`
  );

  process.exit(fallos.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("Error del script:", e.message);
  process.exit(1);
});
