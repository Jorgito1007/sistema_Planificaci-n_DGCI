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
    const j =
      crypto.randomInt(i + 1);

    [chars[i], chars[j]] =
      [chars[j], chars[i]];
  }

  return chars.join("");
}

// ============================================================
// POST
// /api/admin/users/[userId]/reset-password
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

    const role = String(
      me.role || ""
    )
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
    // OBTENER USER ID
    // ========================================================

    const resolvedParams =
      await params;

  const { id } = await params;

const userId = id;

    console.log(
      "RESET PASSWORD PARAMS:",
      resolvedParams
    );

    console.log(
      "RESET PASSWORD USER ID:",
      userId
    );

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

    // ========================================================
    // 3. BUSCAR USUARIO
    // ========================================================

    const pool =
      await getPool();

    const result =
      await pool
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
            U.Cargo,
            U.IsActive,
            R.RoleKey,
            R.RoleName
          FROM dbo.Usuarios_Dgci U
          LEFT JOIN dbo.UserRoles_Dgci UR
            ON UR.UserId = U.UserId
          LEFT JOIN dbo.Roles_Dgci R
            ON R.RoleId = UR.RoleId
          WHERE U.UserId = @UserId;
        `);

    const user =
      result.recordset[0];

    if (!user) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "El usuario no existe.",
        },
        {
          status: 404,
        }
      );
    }

    // ========================================================
    // 4. GENERAR NUEVA CONTRASEÑA TEMPORAL
    // ========================================================

    const temporaryPassword =
      generateTemporaryPassword(
        12
      );

    const passwordHash =
      await bcrypt.hash(
        temporaryPassword,
        10
      );

    // ========================================================
    // 5. ACTUALIZAR CONTRASEÑA
    // ========================================================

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
    // 6. CONSTRUIR URL DEL LOGIN
    // ========================================================

    const appUrl =
      (
        process.env
          .NEXT_PUBLIC_APP_URL ||
        "http://sci.uncsm.edu.ni:3000"
      ).replace(/\/$/, "");

    const loginUrl =
      `${appUrl}/auth/login`;

    // ========================================================
    // 7. ENVIAR CORREO
    // ========================================================

    let emailSent =
      false;

    let warning:
      | string
      | null = null;

    try {
      await sendMail({
        to:
          String(
            user.Email
          ).trim(),

        subject:
          "SCI - Reinicio de contraseña",

        html:
          buildResetPasswordEmail({
            fullName:
              String(
                user.FullName ||
                  user.Email
              ).trim(),

            email:
              String(
                user.Email
              ).trim(),

            temporaryPassword,

            loginUrl,
          }),
      });

      emailSent =
        true;
    } catch (mailError) {
      console.error(
        "Error enviando correo de reinicio de contraseña:",
        mailError
      );

      warning =
        "La contraseña fue reiniciada, pero no fue posible enviar el correo al usuario.";
    }

    // ========================================================
    // 8. RESPUESTA
    // ========================================================

    return NextResponse.json(
      {
        ok: true,

        message:
          emailSent
            ? "La contraseña fue reiniciada y enviada al correo institucional."
            : "La contraseña fue reiniciada.",

        emailSent,

        warning,
      },
      {
        status: 200,
      }
    );
  } catch (error) {
    console.error(
      "Error reiniciando contraseña:",
      error
    );

    return NextResponse.json(
      {
        ok: false,
        error:
          "No se pudo reiniciar la contraseña del usuario.",

        detail:
          "Contacte al administrador del sistema.",
      },
      {
        status: 500,
      }
    );
  }
}