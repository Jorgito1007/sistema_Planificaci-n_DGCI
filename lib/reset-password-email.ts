import { escapeHtml } from "@/lib/sanitize-html";

// ============================================================
// PLANTILLA DEL CORREO DE CONTRASEÑA TEMPORAL
//
// Compartida por:
//   - POST /api/admin/users/[id]/reset-password  (reinicio, solo correo)
//   - POST /api/admin/users/[id]/temp-password   (contraseña temporal)
//
// Se mantiene en un solo lugar para que ambos flujos envíen
// exactamente el mismo correo.
// ============================================================

export function buildResetPasswordEmail({
  fullName,
  email,
  temporaryPassword,
  loginUrl,
}: {
  fullName: string;
  email: string;
  temporaryPassword: string;
  loginUrl: string;
}) {
  const safeName =
    escapeHtml(fullName);

  const safeEmail =
    escapeHtml(email);

  const safePassword =
    escapeHtml(temporaryPassword);

  const safeUrl =
    escapeHtml(loginUrl);

  return `
    <!DOCTYPE html>

    <html lang="es">

    <head>

      <meta charset="UTF-8" />

      <meta
        name="viewport"
        content="width=device-width, initial-scale=1.0"
      />

      <title>
        Reinicio de contraseña SCI
      </title>

    </head>

    <body
      style="
        margin:0;
        padding:0;
        background:#f4f6f8;
        font-family:Arial,Helvetica,sans-serif;
        color:#1e293b;
      "
    >

      <table
        width="100%"
        cellpadding="0"
        cellspacing="0"
        border="0"
        style="
          background:#f4f6f8;
          padding:32px 12px;
        "
      >

        <tr>

          <td align="center">

            <table
              width="100%"
              cellpadding="0"
              cellspacing="0"
              border="0"
              style="
                max-width:620px;
                background:#ffffff;
                border-radius:18px;
                overflow:hidden;
                box-shadow:0 8px 30px rgba(15,23,42,.08);
              "
            >

              <!-- ============================================= -->
              <!-- ENCABEZADO                                    -->
              <!-- ============================================= -->

              <tr>

                <td
                  style="
                    padding:30px;
                    text-align:center;
                    background:#0B4DA2;
                    color:#ffffff;
                  "
                >

                  <div
                    style="
                      font-size:13px;
                      font-weight:700;
                      letter-spacing:1.5px;
                      text-transform:uppercase;
                      opacity:.85;
                    "
                  >
                    Universidad Nacional Casimiro Sotelo Montenegro
                  </div>

                  <div
                    style="
                      margin-top:10px;
                      font-size:26px;
                      font-weight:800;
                    "
                  >
                    Sistema de Control Interno
                  </div>

                  <div
                    style="
                      margin-top:5px;
                      font-size:16px;
                      font-weight:600;
                    "
                  >
                    SCI
                  </div>

                </td>

              </tr>


              <!-- ============================================= -->
              <!-- CONTENIDO                                     -->
              <!-- ============================================= -->

              <tr>

                <td
                  style="
                    padding:32px;
                  "
                >

                  <div
                    style="
                      font-size:22px;
                      font-weight:700;
                      color:#0f172a;
                    "
                  >
                    Contraseña restablecida
                  </div>


                  <p
                    style="
                      margin:18px 0 0;
                      font-size:15px;
                      line-height:1.7;
                      color:#475569;
                    "
                  >
                    Estimado(a)
                    <strong>
                      ${safeName}
                    </strong>:
                  </p>


                  <p
                    style="
                      margin:12px 0 0;
                      font-size:15px;
                      line-height:1.7;
                      color:#475569;
                    "
                  >
                    La contraseña de su cuenta en el
                    <strong>
                      Sistema de Control Interno (SCI)
                    </strong>
                    ha sido restablecida por un administrador.
                  </p>


                  <p
                    style="
                      margin:12px 0 0;
                      font-size:15px;
                      line-height:1.7;
                      color:#475569;
                    "
                  >
                    Se ha generado una nueva contraseña temporal
                    para que pueda ingresar nuevamente al sistema.
                  </p>


                  <!-- ========================================= -->
                  <!-- CREDENCIALES                              -->
                  <!-- ========================================= -->

                  <div
                    style="
                      margin-top:24px;
                      padding:20px;
                      background:#f8fafc;
                      border:1px solid #e2e8f0;
                      border-radius:14px;
                    "
                  >

                    <div
                      style="
                        font-size:12px;
                        font-weight:700;
                        color:#64748b;
                        text-transform:uppercase;
                        letter-spacing:.8px;
                      "
                    >
                      Correo institucional
                    </div>

                    <div
                      style="
                        margin-top:6px;
                        font-size:15px;
                        font-weight:700;
                        color:#0f172a;
                      "
                    >
                      ${safeEmail}
                    </div>


                    <div
                      style="
                        margin-top:20px;
                        font-size:12px;
                        font-weight:700;
                        color:#64748b;
                        text-transform:uppercase;
                        letter-spacing:.8px;
                      "
                    >
                      Nueva contraseña temporal
                    </div>


                    <div
                      style="
                        margin-top:8px;
                        padding:14px;
                        background:#ffffff;
                        border:1px dashed #c7a97a;
                        border-radius:10px;
                        text-align:center;
                        font-family:Consolas,Monaco,monospace;
                        font-size:20px;
                        font-weight:800;
                        letter-spacing:2px;
                        color:#0f172a;
                      "
                    >
                      ${safePassword}
                    </div>

                  </div>


                  <!-- ========================================= -->
                  <!-- BOTÓN                                     -->
                  <!-- ========================================= -->

                  <div
                    style="
                      text-align:center;
                      margin:28px 0;
                    "
                  >

                    <a
                      href="${safeUrl}"
                      style="
                        display:inline-block;
                        background:#c7a97a;
                        color:#ffffff;
                        text-decoration:none;
                        font-size:16px;
                        font-weight:700;
                        padding:15px 30px;
                        border-radius:999px;
                      "
                    >
                      INGRESAR AL SCI
                    </a>

                  </div>


                  <!-- ========================================= -->
                  <!-- INSTRUCCIONES                             -->
                  <!-- ========================================= -->

                  <div
                    style="
                      margin-top:24px;
                      padding:20px;
                      background:#fffbeb;
                      border:1px solid #fde68a;
                      border-radius:14px;
                    "
                  >

                    <div
                      style="
                        font-size:14px;
                        font-weight:700;
                        color:#92400e;
                      "
                    >
                      Importante
                    </div>


                    <ol
                      style="
                        margin:12px 0 0;
                        padding-left:20px;
                        color:#78350f;
                        font-size:14px;
                        line-height:1.8;
                      "
                    >

                      <li>
                        Ingrese al SCI utilizando su correo institucional.
                      </li>

                      <li>
                        Utilice la contraseña temporal proporcionada en este correo.
                      </li>

                      <li>
                        El sistema le solicitará establecer una nueva contraseña personal.
                      </li>

                      <li>
                        La nueva contraseña deberá cumplir los requisitos de seguridad establecidos.
                      </li>

                    </ol>

                  </div>


                  <!-- ========================================= -->
                  <!-- SEGURIDAD                                 -->
                  <!-- ========================================= -->

                  <div
                    style="
                      margin-top:24px;
                      padding-top:20px;
                      border-top:1px solid #e2e8f0;
                    "
                  >

                    <p
                      style="
                        margin:0;
                        font-size:13px;
                        line-height:1.7;
                        color:#64748b;
                      "
                    >
                      Por seguridad, no comparta su contraseña con otras personas.
                      El personal administrador del SCI nunca le solicitará su
                      contraseña personal.
                    </p>

                  </div>

                </td>

              </tr>


              <!-- ============================================= -->
              <!-- PIE                                           -->
              <!-- ============================================= -->

              <tr>

                <td
                  style="
                    padding:22px 30px;
                    text-align:center;
                    background:#f8fafc;
                    border-top:1px solid #e2e8f0;
                  "
                >

                  <div
                    style="
                      font-size:12px;
                      color:#64748b;
                    "
                  >
                    Sistema de Control Interno - SCI
                  </div>

                  <div
                    style="
                      margin-top:4px;
                      font-size:11px;
                      color:#94a3b8;
                    "
                  >
                    Universidad Nacional Casimiro Sotelo Montenegro
                  </div>

                </td>

              </tr>

            </table>

          </td>

        </tr>

      </table>

    </body>

    </html>
  `;
}
