import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  crearHandlerRecibirAlerta,
  type AlmacenAlertas,
  type ServicioAlerta,
  type TicketAlerta,
} from "./handler.ts";

// Este webhook solo recibe eventos de caída; cada envío debe incluir
// alerta_id, service_id y categoria (nombre exacto del catálogo).
const handler = crearHandlerRecibirAlerta({
  obtenerSecreto: () => Deno.env.get("ITICKET_ALERTA_TOKEN"),
  crearAlmacen: (): AlmacenAlertas => {
    const url = Deno.env.get("SUPABASE_URL");
    const clave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !clave) throw new Error("Falta la configuración de Supabase");

    // El tipo generado local aún no refleja servicios/servicio_id; la validación
    // del contrato del webhook vive en handler.ts y el secreto permanece server-side.
    const supabase = createClient(url, clave);

    return {
      async buscarTicket(alertaId): Promise<TicketAlerta | null> {
        const { data, error } = await supabase
          .from("tickets")
          .select("*")
          .eq("alerta_id", alertaId)
          .maybeSingle();
        if (error) throw new Error("No se pudo consultar la alerta existente");
        return data as TicketAlerta | null;
      },
      async buscarServicio(serviceId): Promise<ServicioAlerta | null> {
        const { data, error } = await supabase
          .from("servicios")
          .select("id, nombre")
          .eq("id", serviceId)
          .maybeSingle();
        if (error) throw new Error("No se pudo consultar el servicio");
        return data as ServicioAlerta | null;
      },
      async buscarCategoria(nombre): Promise<number | null> {
        const { data, error } = await supabase
          .from("categorias")
          .select("id")
          .eq("nombre", nombre)
          .maybeSingle();
        if (error) throw new Error("No se pudo consultar la categoría");
        return data?.id ?? null;
      },
      async insertarTicket(ticket) {
        const { data, error } = await supabase
          .from("tickets")
          .insert(ticket)
          .select("*")
          .single();
        if (error) return { ticket: null, codigoError: error.code };
        return { ticket: data as TicketAlerta };
      },
    };
  },
});

serve(handler);
