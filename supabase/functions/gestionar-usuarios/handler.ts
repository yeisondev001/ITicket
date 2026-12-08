// Lógica de la gestión de usuarios (#13), sin dependencias de Deno para poder
// probarla. index.ts conecta las operaciones con Supabase.

export const ROLES = ["usuario", "tecnico", "supervisor", "administrador"];

export interface UsuarioGestionado {
  id: string;
  nombre: string;
  correo: string;
  rol: string;
  activo: boolean;
}

export interface CambiosPerfil {
  nombre?: string;
  rol?: string;
  activo?: boolean;
}

export interface Operaciones {
  listar(): Promise<UsuarioGestionado[]>;
  crearCuenta(correo: string, contrasena: string, nombre: string): Promise<string>;
  borrarCuenta(id: string): Promise<void>;
  actualizarPerfil(id: string, cambios: CambiosPerfil): Promise<void>;
  bloquearCuenta(id: string, bloqueada: boolean): Promise<void>;
}

// Error cuyo mensaje se le puede mostrar al administrador.
export class ErrorPeticion extends Error {
  status: number;
  constructor(mensaje: string, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function nombreValido(valor: unknown): string {
  const nombre = texto(valor);
  if (!nombre || nombre.length > 100) throw new ErrorPeticion("Escribe un nombre de hasta 100 caracteres.");
  return nombre;
}

function rolValido(valor: unknown): string {
  const rol = texto(valor);
  if (!ROLES.includes(rol)) throw new ErrorPeticion("El rol no es válido.");
  return rol;
}

// `adminId` es quien hace la petición; ya se comprobó que es administrador.
export async function atender(cuerpo: Record<string, unknown>, adminId: string, ops: Operaciones) {
  switch (cuerpo.accion) {
    case "listar":
      return { usuarios: await ops.listar() };

    case "crear": {
      const nombre = nombreValido(cuerpo.nombre);
      const rol = rolValido(cuerpo.rol);
      const correo = texto(cuerpo.correo).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw new ErrorPeticion("El correo no es válido.");
      const contrasena = typeof cuerpo.contrasena === "string" ? cuerpo.contrasena : "";
      if (contrasena.length < 8) throw new ErrorPeticion("La contraseña debe tener al menos 8 caracteres.");

      const id = await ops.crearCuenta(correo, contrasena, nombre);
      try {
        await ops.actualizarPerfil(id, { nombre, rol });
      } catch (error) {
        // Sin el rol pedido la cuenta queda a medias: se deshace.
        await ops.borrarCuenta(id);
        throw error;
      }
      return { id };
    }

    case "editar": {
      const id = texto(cuerpo.id);
      if (!id) throw new ErrorPeticion("Falta el usuario.");
      const nombre = nombreValido(cuerpo.nombre);
      const rol = rolValido(cuerpo.rol);
      if (id === adminId && rol !== "administrador") {
        throw new ErrorPeticion("No puedes quitarte a ti mismo el rol de administrador.");
      }
      await ops.actualizarPerfil(id, { nombre, rol });
      return { id };
    }

    case "estado": {
      const id = texto(cuerpo.id);
      if (!id || typeof cuerpo.activo !== "boolean") throw new ErrorPeticion("Faltan datos.");
      if (id === adminId && !cuerpo.activo) throw new ErrorPeticion("No puedes desactivar tu propia cuenta.");
      await ops.actualizarPerfil(id, { activo: cuerpo.activo });
      await ops.bloquearCuenta(id, !cuerpo.activo);
      return { id };
    }

    default:
      throw new ErrorPeticion("Acción no reconocida.");
  }
}
