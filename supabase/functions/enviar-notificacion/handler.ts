// Avisos de escalamiento (#26 y #27), sin dependencias de Deno para poder
// probarlos. index.ts lee los Secrets y llama a estas funciones.

export interface TicketEscalado {
  id: number;
  titulo: string;
  prioridad: string;
  nivel: number;
}

export interface Configuracion {
  telegramToken?: string;
  telegramChatId?: string;
  resendApiKey?: string;
  correoSupervisor?: string; // uno o varios separados por coma
  correoRemitente?: string;
}

export type ResultadoCanal = "enviado" | "fallido" | "sin_configurar";

const REMITENTE_POR_DEFECTO = "ITicket <onboarding@resend.dev>";

// El ticket que acaba de escalar, o null si el cambio no es un escalamiento.
// Recibe el formato de los webhooks de la base: { record, old_record }.
export function ticketEscalado(cuerpo: unknown): TicketEscalado | null {
  const { record, old_record: anterior } = (cuerpo ?? {}) as {
    record?: Record<string, unknown>;
    old_record?: Record<string, unknown>;
  };
  const nivel = Number(record?.nivel_escalamiento ?? 0);
  const nivelAnterior = Number(anterior?.nivel_escalamiento ?? 0);
  if (record?.estado !== "escalado" || (anterior?.estado === "escalado" && nivel <= nivelAnterior)) return null;
  return {
    id: Number(record.id),
    titulo: String(record.titulo ?? "Sin título"),
    prioridad: record.prioridad ? String(record.prioridad) : "",
    nivel,
  };
}

// El título lo escribe el usuario: se escapa antes de meterlo en HTML.
const escapar = (texto: string) => texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const encabezado = (t: TicketEscalado) => `Ticket escalado${t.nivel > 0 ? ` a nivel ${t.nivel}` : ""}`;

export function mensajeTelegram(t: TicketEscalado): string {
  const prioridad = t.prioridad ? ` · ${escapar(t.prioridad)}` : "";
  return `🚨 <b>${encabezado(t)}</b>\n\n<b>${escapar(t.titulo)}</b>\nTCK-${t.id}${prioridad}`;
}

// Plantilla del correo al supervisor.
export function correoEscalamiento(t: TicketEscalado) {
  const filas: [string, string][] = [
    ["Ticket", `TCK-${t.id}`],
    ["Título", t.titulo],
    ["Prioridad", t.prioridad || "Sin definir"],
    ["Nivel de escalamiento", String(t.nivel)],
  ];
  const cierre = "El ticket no se atendió dentro de su SLA. Revísalo en ITicket.";
  return {
    // El asunto va en una sola línea.
    asunto: `[ITicket] ${encabezado(t)}: TCK-${t.id} ${t.titulo}`.replace(/\s+/g, " ").slice(0, 150),
    texto: `${encabezado(t)}\n\n${filas.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${cierre}`,
    html:
      `<div style="font-family:sans-serif;color:#111">` +
      `<h2 style="color:#b91c1c">${encabezado(t)}</h2>` +
      `<table cellpadding="6">` +
      filas.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${escapar(v)}</td></tr>`).join("") +
      `</table><p>${cierre}</p></div>`,
  };
}

async function enviar(pedir: typeof fetch, canal: string, url: string, opciones: RequestInit): Promise<ResultadoCanal> {
  try {
    const respuesta = await pedir(url, opciones);
    if (respuesta.ok) return "enviado";
    console.error(`${canal} rechazó el aviso (${respuesta.status}): ${await respuesta.text()}`);
  } catch (error) {
    // No se registra la excepción completa: la URL de Telegram lleva el token.
    console.error(`No se pudo conectar con ${canal}: ${error instanceof Error ? error.name : "error"}`);
  }
  return "fallido";
}

// Cada canal va por su cuenta: si uno falla o no está configurado, el otro
// se envía igual.
export async function avisar(t: TicketEscalado, config: Configuracion, pedir: typeof fetch = fetch) {
  const telegram = async (): Promise<ResultadoCanal> => {
    if (!config.telegramToken || !config.telegramChatId) return "sin_configurar";
    return await enviar(pedir, "Telegram", `https://api.telegram.org/bot${config.telegramToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: config.telegramChatId, text: mensajeTelegram(t), parse_mode: "HTML" }),
    });
  };

  const correo = async (): Promise<ResultadoCanal> => {
    const destinatarios = (config.correoSupervisor ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    if (!config.resendApiKey || destinatarios.length === 0) return "sin_configurar";
    const { asunto, texto, html } = correoEscalamiento(t);
    return await enviar(pedir, "Resend", "https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.resendApiKey}` },
      body: JSON.stringify({
        from: config.correoRemitente || REMITENTE_POR_DEFECTO,
        to: destinatarios,
        subject: asunto,
        text: texto,
        html,
      }),
    });
  };

  const [resultadoTelegram, resultadoCorreo] = await Promise.all([telegram(), correo()]);
  return { telegram: resultadoTelegram, correo: resultadoCorreo };
}
