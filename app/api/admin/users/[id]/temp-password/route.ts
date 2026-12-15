import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import crypto from "crypto";

import { getPool, sql } from "@/lib/db";
import { getCurrentUser } from "@/lib/current-user";
import { sendMail } from "@/lib/sendMail";
import { buildResetPasswordEmail } from "@/lib/reset-password-email";

// ============================================================
// GENERAR CONTRASEÑA TEMPORAL
// ============================================================

function generateTemporaryPassword(length = 12) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const numbers = "23456789";
  const symbols = "!@#$%&*?";

  const all =
    upper +
    lower +
    numbers +
    symbols;

  const chars: string[] = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    numbers[crypto.randomInt(numbers.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];

  while (chars.length < length) {
    chars.push(
      all[crypto.randomInt(all.length)]
    );
  }

  // Mezclar usando crypto
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);

    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join("");
}

// ============================================================
// VALIDAR CONTRASEÑA ESCRITA POR EL ADMINISTRADOR
//
// Reglas mínimas (la contraseña real que el usuario ponga
// después sí exige mayúscula/minúscula/símbolo, igual que
// changeTemporaryPassword):
//   - entre 8 y 64 caracteres
//   - al menos una letra y un número
//   - sin espacios (para poder dictarla/pegarla sin sorpresas)
//
// Devuelve null si es válida o el mensaje de error si no.
// ============================================================

function validarPasswordPersonalizada(
  valor: string
): string | null {
  const pw = String(valor ?? "");

  if (pw.length < 8) {
    return "Debe tener al menos 8 caracteres.";
  }

  if (pw.length > 64) {
    return "No puede superar los 64 caracteres.";
  }

  if (!/[A-Za-z]/.test(pw)) {
    return "Debe incluir al menos una letra.";
  }

  if (!/[0-9]/.test(pw)) {
    return "Debe incluir al menos un número.";
  }

  if (/\s/.test(pw)) {
    return "No puede contener espacios.";
  }

  return null;
}

// ============================================================
// POST
// /api/admin/users/[userId]/temp-password
//
// Asigna una contraseña temporal y la devuelve en texto plano
// (una sola vez) para que el administrador pueda:
//
//   1. Entrar con ese usuario y verificar que ve todos los
//      módulos que se le asignaron.
//   2. Entregársela al usuario antes de que defina su
//      contraseña definitiva.
//
// En dbo.Usuarios_Dgci solo se guarda el HASH (bcrypt) y
// MustChangePassword = 1, de modo que al primer inicio de
// sesión el usuario queda obligado a crear su contraseña real.
//
// Body (JSON, opcional):
//   { "password": "Clave1234" }   -> usar esta contraseña
//   { } o { "password": "" }      -> generar una automática
//   { "sendEmail": true }         -> además enviarla por correo
// ============================================================

export async function POST(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      id: string;
    }>;
  }
) {
  try {
    // ========================================================
    // 1. VALIDAR USUARIO ACTUAL
    // ========================================================

    const me = await getCurrentUser();

    if (!me) {
      return NextResponse.json(
        {
          ok: false,
          error: "No autenticado.",
        },
        {
          status: 401,
        }
      );
    }

    // ========================================================
    // 2. SOLO ADMINISTRADOR
    // ========================================================

    const role = String(me.role || "")
      .trim()
      .toLowerCase();

    if (role !== "administrador") {
      return NextResponse.json(
        {
          ok: false,
          error: "No autorizado.",
        },
        {
          status: 403,
        }
      );
    }

    // ========================================================
    // 3. OBTENER USER ID
    // ========================================================

    const { id } = await params;

    const userId = String(id || "").trim();

    if (
      !userId ||
      userId === "undefined" ||
      userId === "null"
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Usuario inválido.",
        },
        {
          status: 400,
        }
      );
    }

    // GUID mal formado: si no se valida aquí, mssql lanza la
    // excepción y la ruta respondería 500 en vez de 400.
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        userId
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Usuario inválido.",
        },
        {
          status: 400,
        }
      );
    }

    // ========================================================
    // 4. LEER BODY
    // ========================================================

    let body: Record<string, unknown> = {};

    try {
      const parsed = await request.json();

      if (parsed && typeof parsed === "object") {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      // Body vacío o no JSON: se asume "generar una automática".
      body = {};
    }

    const sendEmail = body?.sendEmail === true;

    const passwordIngresada =
      typeof body?.password === "string"
        ? body.password.trim()
        : "";

    // ========================================================
    // 5. DEFINIR LA CONTRASEÑA
    // ========================================================

    let temporaryPassword: string;

    if (passwordIngresada) {
      const errorValidacion =
        validarPasswordPersonalizada(
          passwordIngresada
        );

      if (errorValidacion) {
        return NextResponse.json(
          {
            ok: false,
            error: errorValidacion,
          },
          {
            status: 400,
          }
        );
      }

      temporaryPassword = passwordIngresada;
    } else {
      temporaryPassword =
        generateTemporaryPassword(12);
    }

    // ========================================================
    // 6. BUSCAR USUARIO
    // ========================================================

    const pool = await getPool();

    const result = await pool
      .request()
      .input(
        "UserId",
        sql.UniqueIdentifier,
        userId
      )
      .query(`
        SELECT TOP 1
          U.UserId,
          U.Email,
          U.FullName,
          U.IsActive
        FROM dbo.Usuarios_Dgci U
        WHERE U.UserId = @UserId;
      `);

    const user = result.recordset[0];

    if (!user) {
      return NextResponse.json(
        {
          ok: false,
          error: "El usuario no existe.",
        },
        {
          status: 404,
        }
      );
    }

    // ========================================================
    // 7. GUARDAR EN dbo.Usuarios_Dgci
    //
    //    PasswordHash      -> hash bcrypt (nunca el texto)
    //    MustChangePassword -> 1 (a la primera que entre,
    //                           deberá crear su contraseña real)
    // ========================================================

    const passwordHash = await bcrypt.hash(
      temporaryPassword,
      10
    );

    await pool
      .request()
      .input(
        "UserId",
        sql.UniqueIdentifier,
        userId
      )
      .input(
        "PasswordHash",
        sql.NVarChar(255),
        passwordHash
      )
      .query(`
        UPDATE dbo.Usuarios_Dgci
        SET
          PasswordHash = @PasswordHash,
          MustChangePassword = 1,
          UpdatedAt = SYSDATETIME()
        WHERE UserId = @UserId;
      `);

    // ========================================================
    // 8. ENVIAR CORREO (opcional)
    // ========================================================

    let emailSent = false;
    let warning: string | null = null;

    if (sendEmail) {
      try {
        const appUrl = (
          process.env.NEXT_PUBLIC_APP_URL ||
          "http://sci.uncsm.edu.ni:3000"
        ).replace(/\/$/, "");

        await sendMail({
          to: String(user.Email).trim(),

          subject: "SCI - Contraseña temporal",

          html: buildResetPasswordEmail({
            fullName: String(
              user.FullName || user.Email
            ).trim(),

            email: String(user.Email).trim(),

            temporaryPassword,

            loginUrl: `${appUrl}/auth/login`,
          }),
        });

        emailSent = true;
      } catch (mailError) {
        console.error(
          "Error enviando correo de contraseña temporal:",
          mailError
        );

        warning =
          "La contraseña fue guardada, pero no fue posible enviar el correo al usuario.";
      }
    }

    // ========================================================
    // 9. RESPUESTA
    //
    //    temporaryPassword viaja en texto plano UNA SOLA VEZ:
    //    en la base solo queda el hash y no es recuperable.
    // ========================================================

    return NextResponse.json(
      {
        ok: true,

        temporaryPassword,

        message: emailSent
          ? "Contraseña temporal guardada y enviada al correo."
          : "Contraseña temporal guardada.",

        emailSent,

        warning,
      },
      {
        status: 200,
      }
    );
  } catch (error) {
    console.error(
      "Error asignando contraseña temporal:",
      error
    );

    return NextResponse.json(
      {
        ok: false,

        error:
          "No se pudo asignar la contraseña temporal.",

        detail:
          "Contacte al administrador del sistema.",
      },
      {
        status: 500,
      }
    );
  }
}
