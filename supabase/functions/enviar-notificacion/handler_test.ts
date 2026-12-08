import { avisar, correoEscalamiento, ticketEscalado } from "./handler.ts";

function igual(actual: unknown, esperado: unknown) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(esperado);
  if (a !== b) throw new Error(`Se esperaba ${b} y llegó ${a}`);
}

const TICKET = { id: 7, titulo: "Caída <del> correo", prioridad: "P1", nivel: 1 };

const CONFIG = {
  telegramToken: "t",
  telegramChatId: "c",
  resendApiKey: "r",
  correoSupervisor: "uno@example.com, dos@example.com",
};

Deno.test("solo avisa al escalar o al subir de nivel", () => {
  const record = { id: 7, titulo: "x", estado: "escalado", nivel_escalamiento: 1 };
  igual(ticketEscalado({ record, old_record: { estado: "nuevo", nivel_escalamiento: 0 } })?.id, 7);
  igual(ticketEscalado({ record, old_record: { estado: "escalado", nivel_escalamiento: 1 } }), null);
  igual(ticketEscalado({ record: { ...record, estado: "resuelto" }, old_record: {} }), null);
});

Deno.test("la plantilla escapa el título", () => {
  const { html, asunto } = correoEscalamiento(TICKET);
  igual(html.includes("Caída &lt;del&gt; correo"), true);
  igual(asunto, "[ITicket] Ticket escalado a nivel 1: TCK-7 Caída <del> correo");
});

Deno.test("el correo sale aunque Telegram falle", async () => {
  let destinatarios: string[] = [];
  const pedir = ((url: string | URL | Request, opciones?: RequestInit) => {
    if (String(url).includes("telegram")) return Promise.reject(new TypeError("sin red"));
    destinatarios = JSON.parse(String(opciones?.body)).to;
    return Promise.resolve(new Response("{}", { status: 200 }));
  }) as typeof fetch;

  igual(await avisar(TICKET, CONFIG, pedir), { telegram: "fallido", correo: "enviado" });
  igual(destinatarios, ["uno@example.com", "dos@example.com"]);
});

Deno.test("un canal sin secretos no se llama", async () => {
  let llamadas = 0;
  const pedir = (() => {
    llamadas++;
    return Promise.resolve(new Response("{}", { status: 200 }));
  }) as typeof fetch;

  const resultado = await avisar(TICKET, { resendApiKey: "r", correoSupervisor: "uno@example.com" }, pedir);
  igual(resultado, { telegram: "sin_configurar", correo: "enviado" });
  igual(llamadas, 1);
});
