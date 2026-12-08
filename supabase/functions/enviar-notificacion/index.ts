import { avisar, ticketEscalado } from "./handler.ts";

// Avisa por Telegram y por correo cuando un ticket pasa a "escalado" o sube de
// nivel. La llama el trigger tickets_avisar_escalamiento (pg_net, servidor a
// servidor), nunca el navegador. Por eso no pide JWT (config.toml) y se protege
// con el token interno.
//
// Todos los datos sensibles salen de los Secrets de Supabase; nunca hay valores
// escritos en el código. Cada canal se activa solo si tiene sus Secrets.
//   ITICKET_INTERNAL_TOKEN  token que debe venir en el encabezado x-iticket-token
//   TELEGRAM_BOT_TOKEN      token del bot (de @BotFather)
//   TELEGRAM_CHAT_ID        chat donde se publica el aviso
//   RESEND_API_KEY          clave de Resend
//   CORREO_SUPERVISOR       destinatarios del correo, separados por coma
//   CORREO_REMITENTE        opcional; por defecto onboarding@resend.dev

const json = (cuerpo: unknown, status: number) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const tokenInterno = Deno.env.get("ITICKET_INTERNAL_TOKEN");
  if (!tokenInterno || req.headers.get("x-iticket-token") !== tokenInterno) {
    return json({ error: "No autorizado" }, 401);
  }

  try {
    const ticket = ticketEscalado(await req.json());
    if (!ticket) return json({ ok: true, mensaje: "Sin cambios que avisar" }, 200);

    const canales = await avisar(ticket, {
      telegramToken: Deno.env.get("TELEGRAM_BOT_TOKEN"),
      telegramChatId: Deno.env.get("TELEGRAM_CHAT_ID"),
      resendApiKey: Deno.env.get("RESEND_API_KEY"),
      correoSupervisor: Deno.env.get("CORREO_SUPERVISOR"),
      correoRemitente: Deno.env.get("CORREO_REMITENTE"),
    });
    const resultados = Object.values(canales);
    if (resultados.includes("enviado")) return json({ ok: true, canales }, 200);
    if (resultados.includes("fallido")) return json({ error: "No se pudo enviar el aviso", canales }, 502);
    return json({ error: "Faltan los secretos de Telegram o de Resend en Supabase", canales }, 500);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Error interno" }, 500);
  }
});
