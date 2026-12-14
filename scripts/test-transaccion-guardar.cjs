/* ============================================================
   PRUEBA DE LA TRANSACCIÓN DE /api/control-interno/guardar

   Escenario de pérdida de datos:
     1) Guardar un principio con 2 preguntas (OK)
     2) Re-guardar con 1ª pregunta válida y 2ª con texto null
        → el SP de cabecera BORRA las 2 filas previas
        → la 1ª se reinserta bien
        → la 2ª falla (error 515: Texto es NOT NULL)
     3) Verificar que el ROLLBACK restauró exactamente las 2
        filas originales (mismos Id y mismo Texto).

   Sin transacción, el paso 3 dejaría solo 1 fila con datos nuevos
   y los originales perdidos.

   node scripts/test-transaccion-guardar.cjs
   ============================================================ */

const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");
const sql = require("mssql");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_ID = "A71305E2-51DC-4530-88F2-B941459F8A76";
const SUBMODULE_KEY = "sa_Entornocontrol";
const PRINCIPIO_ID = 3; // no tenía cabecera: se crea y se limpia al final

const env = fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
const JWT_SECRET = env.split(/\r?\n/).find((l) => l.startsWith("JWT_SECRET=")).split("=").slice(1).join("=");
const CONN = env.split(/\r?\n/).find((l) => l.startsWith("SQLSERVER_CONNECTION_STRING=")).split("=").slice(1).join("=");

const token = jwt.sign(
  { userId: ADMIN_ID, email: "jorge.leiva@uncsm.edu.ni", role: "administrador", mustChangePassword: false },
  JWT_SECRET,
  { expiresIn: "1h" }
);

function armarPregunta(numero, texto) {
  return {
    numero,
    texto,
    cargo: "",
    existe: 1,
    aprobado: 1,
    difundido: 0,
    estaPresente: "SI",
    implementado: 0,
    actualizado: 0,
    estaFuncionando: "NO",
    calificacion: 2,
    nivel: "Bajo",
    tipoDocumento: "",
    descripcion: "",
    fechaEmision: "",
    interna: "",
    externa: "",
    habilitarInterna: false,
    habilitarExterna: false,
  };
}

function armarPayload(preguntas) {
  return {
    subModuleKey: SUBMODULE_KEY,
    principioId: PRINCIPIO_ID,
    principioTitulo: "Principio 3",
    color: "bg-yellow-500",
    rowColor: "bg-[#fff2cc]",
    preguntaGeneral: { numero: `${PRINCIPIO_ID}.`, texto: "Pregunta general de prueba" },
    preguntas,
  };
}

async function guardar(payload) {
  const res = await fetch(BASE + "/api/control-interno/guardar", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: `auth_token=${token}` },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json() };
}

async function main() {
  const pool = await sql.connect(CONN);

  const leerDetalles = async () => {
    const r = await pool.request().query(`
      SELECT d.Id, d.Numero, d.Texto
      FROM dbo.EvaluacionesPrincipioDetalleDGCI d
      INNER JOIN dbo.EvaluacionesPrincipioDGCI e ON e.Id = d.EvaluacionPrincipioId
      INNER JOIN dbo.submodulos_dgci s ON s.SubModuleId = e.SubModuleId
      WHERE s.SubModuleKey = '${SUBMODULE_KEY}' AND e.PrincipioId = ${PRINCIPIO_ID}
      ORDER BY d.Id;
    `);
    return r.recordset;
  };

  const limpiar = async () => {
    await pool.request().query(`
      DELETE d
      FROM dbo.EvaluacionesPrincipioDetalleDGCI d
      INNER JOIN dbo.EvaluacionesPrincipioDGCI e ON e.Id = d.EvaluacionPrincipioId
      INNER JOIN dbo.submodulos_dgci s ON s.SubModuleId = e.SubModuleId
      WHERE s.SubModuleKey = '${SUBMODULE_KEY}' AND e.PrincipioId = ${PRINCIPIO_ID};

      DELETE e
      FROM dbo.EvaluacionesPrincipioDGCI e
      INNER JOIN dbo.submodulos_dgci s ON s.SubModuleId = e.SubModuleId
      WHERE s.SubModuleKey = '${SUBMODULE_KEY}' AND e.PrincipioId = ${PRINCIPIO_ID};
    `);
  };

  const resultados = [];
  const check = (nombre, cond, detalle) => {
    resultados.push({ caso: nombre, resultado: cond ? "PASS" : "FAIL", detalle });
  };

  // ---------- PREPARACIÓN ----------
  await limpiar();

  // ---------- T1: guardado inicial válido ----------
  const t1 = await guardar(
    armarPayload([
      armarPregunta("3.1.1", "Pregunta uno original"),
      armarPregunta("3.1.2", "Pregunta dos original"),
    ])
  );
  check("T1: guardado inicial → 200", t1.status === 200, `status=${t1.status}`);

  const originales = await leerDetalles();
  check("T1: quedan 2 filas", originales.length === 2, `filas=${originales.length}`);
  check(
    "T1: textos originales correctos",
    originales.map((r) => r.Texto).join("|") === "Pregunta uno original|Pregunta dos original",
    originales.map((r) => `${r.Id}:${r.Texto}`).join(" | ")
  );

  const idsOriginales = originales.map((r) => r.Id);

  // ---------- T2: fallo a mitad del guardado ----------
  const t2 = await guardar(
    armarPayload([
      armarPregunta("3.1.1", "Pregunta uno MODIFICADA"), // ésta sí se inserta
      { ...armarPregunta("3.1.2", "x"), texto: null },    // ésta revienta (515)
    ])
  );
  check("T2: fallo forzado → 500", t2.status === 500, `status=${t2.status} msg=${t2.body && t2.body.message}`);
  check(
    "T2: mensaje genérico (no filtra error de BD)",
    t2.body && t2.body.message === "Ocurrió un error al guardar la evaluación.",
    t2.body && t2.body.message
  );

  // ---------- T3: el ROLLBACK debe restaurar los datos originales ----------
  const despues = await leerDetalles();
  const idsDespues = despues.map((r) => r.Id);

  check(
    "T3: siguen siendo exactamente las 2 filas originales",
    despues.length === 2 && idsDespues.join(",") === idsOriginales.join(","),
    `antes=[${idsOriginales}] después=[${idsDespues}]`
  );

  check(
    "T3: los textos originales NO fueron sobrescritos",
    despues.map((r) => r.Texto).join("|") === "Pregunta uno original|Pregunta dos original",
    despues.map((r) => `${r.Id}:${r.Texto}`).join(" | ")
  );

  check(
    "T3: no quedó la fila 'MODIFICADA' (nada parcial persistió)",
    !despues.some((r) => r.Texto === "Pregunta uno MODIFICADA"),
    despues.map((r) => r.Texto).join(" | ")
  );

  // ---------- T4: tras el fallo, un guardado limpio sí funciona ----------
  const t4 = await guardar(
    armarPayload([
      armarPregunta("3.1.1", "Pregunta uno final"),
      armarPregunta("3.1.2", "Pregunta dos final"),
    ])
  );
  check("T4: guardado válido tras el fallo → 200", t4.status === 200, `status=${t4.status}`);
  const final = await leerDetalles();
  check("T4: 2 filas finales", final.length === 2, `filas=${final.length}`);

  // ---------- LIMPIEZA ----------
  await limpiar();
  const limpia = await leerDetalles();
  check("Limpieza: 0 filas de prueba", limpia.length === 0, `filas=${limpia.length}`);

  await pool.close();

  console.table(resultados);
  const fallos = resultados.filter((r) => r.resultado !== "PASS");
  console.log(fallos.length === 0 ? "✅ TODAS LAS PRUEBAS PASARON" : `⚠️ ${fallos.length} fallas`);
  process.exit(fallos.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("Error del script:", e.message);
  process.exit(1);
});
