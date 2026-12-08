import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { atender, ErrorPeticion, type Operaciones } from "./handler.ts";

// Gestión de usuarios (#13). Solo la puede usar un administrador activo.
// Crear y bloquear cuentas necesita la clave service_role, que nunca sale del
// servidor. La tabla perfiles se lee y escribe con la sesión del administrador,
// así las políticas RLS también lo controlan.

const ORIGENES = [
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
  /^https:\/\/iticket-gamma\.vercel\.app$/,
  /^https:\/\/iticket-[a-z0-9-]+-yeisondev001s-projects\.vercel\.app$/,
];

function cabecerasCors(origen: string | null): Record<string, string> {
  if (!origen || !ORIGENES.some((patron) => patron.test(origen))) return {};
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

Deno.serve(async (req) => {
  const cors = cabecerasCors(req.headers.get("origin"));
  const json = (cuerpo: unknown, status: number) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  try {
    const autorizacion = req.headers.get("authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL")!;
    const sesion = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false },
      global: { headers: { Authorization: autorizacion } },
    });
    const { data: quien } = await sesion.auth.getUser(autorizacion.replace(/^Bearer\s+/i, ""));
    if (!quien.user) return json({ error: "Inicia sesión de nuevo." }, 401);

    const { data: perfil } = await sesion.from("perfiles").select("rol, activo").eq("id", quien.user.id).maybeSingle();
    if (!perfil?.activo || perfil.rol !== "administrador") {
      return json({ error: "Solo un administrador puede gestionar usuarios." }, 403);
    }

    const servidor = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    const operaciones: Operaciones = {
      async listar() {
        const { data: perfiles, error } = await sesion.from("perfiles").select("id, nombre, rol, activo").order("nombre");
        if (error) throw error;
        const correos = new Map<string, string>();
        for (let page = 1; ; page++) {
          const { data, error: errorCuentas } = await servidor.auth.admin.listUsers({ page, perPage: 200 });
          if (errorCuentas) throw errorCuentas;
          for (const cuenta of data.users) correos.set(cuenta.id, cuenta.email ?? "");
          if (data.users.length < 200) break;
        }
        return perfiles.map((p) => ({ ...p, correo: correos.get(p.id) ?? "" }));
      },
      async crearCuenta(correo, contrasena, nombre) {
        const { data, error } = await servidor.auth.admin.createUser({
          email: correo,
          password: contrasena,
          email_confirm: true,
          user_metadata: { nombre },
        });
        if (error?.code === "email_exists") throw new ErrorPeticion("Ya existe una cuenta con ese correo.", 409);
        if (error?.code === "weak_password") throw new ErrorPeticion("La contraseña es demasiado débil.");
        if (error) throw error;
        return data.user.id;
      },
      async borrarCuenta(id) {
        const { error } = await servidor.auth.admin.deleteUser(id);
        if (error) throw error;
      },
      async actualizarPerfil(id, cambios) {
        const { data, error } = await sesion.from("perfiles").update(cambios).eq("id", id).select("id");
        if (error) throw error;
        if (!data.length) throw new ErrorPeticion("No existe ese usuario.", 404);
      },
      async bloquearCuenta(id, bloqueada) {
        // ban_duration impide iniciar sesión y renovar la que ya tenga.
        const { error } = await servidor.auth.admin.updateUserById(id, { ban_duration: bloqueada ? "876000h" : "none" });
        if (error) throw error;
      },
    };

    return json(await atender(await req.json(), quien.user.id, operaciones), 200);
  } catch (error) {
    if (error instanceof ErrorPeticion) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "No se pudo completar la operación." }, 500);
  }
});
