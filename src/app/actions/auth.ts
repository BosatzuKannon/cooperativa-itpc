"use server";

import { redirect } from "next/navigation";
import { compare } from "bcryptjs";

import { requierePin } from "@/lib/calculations";
import {
  esRolUsuario,
  obtenerRutaInicioPorRol,
} from "@/lib/auth/navigation";
import type { CheckCedulaResult, LoginActionResult } from "@/lib/auth/types";
import type { RolUsuario } from "@/lib/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { cedulaSchema, pinSchema } from "@/lib/validations/auth";

export type { CheckCedulaResult, LoginActionResult } from "@/lib/auth/types";

const MENSAJE_CEDULA_NO_REGISTRADA =
  "No encontramos una cuenta registrada con esa cédula. Verifica el número e inténtalo de nuevo.";

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

interface PerfilAutenticacion {
  id: string;
  rol: RolUsuario;
  pinHash: string | null;
  esComite: boolean;
}

async function buscarSocioYPerfil(identificacion: string): Promise<
  | { encontrado: true; perfil: PerfilAutenticacion }
  | { encontrado: false; error?: string }
> {
  const admin = createAdminSupabaseClient();

  const { data: socioData, error: socioError } = await admin
    .from("socios")
    .select("id, identificacion")
    .eq("identificacion", identificacion)
    .maybeSingle();

  if (socioError) {
    return {
      encontrado: false,
      error:
        "No fue posible verificar la cédula en este momento. Inténtalo de nuevo en unos segundos.",
    };
  }

  if (!esObjeto(socioData) || typeof socioData.id !== "string") {
    return { encontrado: false };
  }

  const { data: perfilData, error: perfilError } = await admin
    .from("perfiles")
    .select("id, socio_id, rol, pin_hash, es_comite")
    .eq("socio_id", socioData.id)
    .maybeSingle();

  if (perfilError || !esObjeto(perfilData)) {
    return { encontrado: false };
  }

  const { id, rol, pin_hash: pinHash, es_comite: esComite } = perfilData;
  if (typeof id !== "string" || !esRolUsuario(rol)) {
    return { encontrado: false };
  }

  return {
    encontrado: true,
    perfil: {
      id,
      rol,
      pinHash: typeof pinHash === "string" && pinHash.length > 0 ? pinHash : null,
      esComite: esComite === true,
    },
  };
}

async function verificarPinHash(pin: string, pinHash: string): Promise<boolean> {
  try {
    return await compare(pin, pinHash);
  } catch {
    return false;
  }
}

export async function checkCedulaAction(
  identificacion: string,
): Promise<CheckCedulaResult> {
  const validacion = cedulaSchema.safeParse(identificacion);
  if (!validacion.success) {
    return {
      exists: false,
      requiresPin: false,
      error:
        validacion.error.issues[0]?.message ??
        "La cédula ingresada no tiene un formato válido.",
    };
  }

  try {
    const busqueda = await buscarSocioYPerfil(validacion.data);
    if (!busqueda.encontrado) {
      return {
        exists: false,
        requiresPin: false,
        ...(busqueda.error ? { error: busqueda.error } : {}),
      };
    }

    return {
      exists: true,
      requiresPin: requierePin(busqueda.perfil.rol),
    };
  } catch {
    return {
      exists: false,
      requiresPin: false,
      error: "Ocurrió un error al verificar la cédula. Inténtalo de nuevo.",
    };
  }
}

export async function loginWithCedulaAction(
  identificacion: string,
  pin?: string,
): Promise<LoginActionResult> {
  let destino: string | null = null;

  try {
    const validacionCedula = cedulaSchema.safeParse(identificacion);
    if (!validacionCedula.success) {
      return {
        error:
          validacionCedula.error.issues[0]?.message ??
          "La cédula ingresada no tiene un formato válido.",
      };
    }

    const busqueda = await buscarSocioYPerfil(validacionCedula.data);
    if (!busqueda.encontrado) {
      return { error: busqueda.error ?? MENSAJE_CEDULA_NO_REGISTRADA };
    }

    const { perfil } = busqueda;

    if (requierePin(perfil.rol)) {
      const validacionPin = pinSchema.safeParse(pin);
      if (!validacionPin.success) {
        return {
          error:
            validacionPin.error.issues[0]?.message ??
            "Debes ingresar tu PIN de 4 dígitos.",
        };
      }

      if (!perfil.pinHash) {
        return {
          error:
            "Esta cuenta no tiene un PIN configurado. Contacta al administrador para restablecerlo.",
        };
      }

      const pinCorrecto = await verificarPinHash(
        validacionPin.data,
        perfil.pinHash,
      );
      if (!pinCorrecto) {
        return {
          error:
            "El PIN ingresado es incorrecto. Verifica tu PIN de 4 dígitos e inténtalo de nuevo.",
        };
      }
    }

    const admin = createAdminSupabaseClient();
    const { data: userData, error: userError } =
      await admin.auth.admin.getUserById(perfil.id);
    const emailAuth = userData?.user?.email;

    if (userError || !userData.user || !emailAuth) {
      return {
        error:
          "No fue posible acceder a los datos de autenticación de la cuenta. Contacta al administrador.",
      };
    }

    const { data: linkData, error: linkError } =
      await admin.auth.admin.generateLink({
        type: "magiclink",
        email: emailAuth,
      });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkError || !hashedToken) {
      return {
        error:
          "No fue posible iniciar sesión en este momento. Inténtalo de nuevo en unos segundos.",
      };
    }

    if (linkData.user && linkData.user.id !== perfil.id) {
      return {
        error:
          "No fue posible validar la identidad de la cuenta. Contacta al administrador.",
      };
    }

    const supabase = await createServerSupabaseClient();
    const { data: otpData, error: otpError } = await supabase.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });

    if (otpError || !otpData.session || !otpData.user) {
      return {
        error:
          "No fue posible crear la sesión de usuario. Verifica tus datos e inténtalo de nuevo.",
      };
    }

    if (otpData.user.id !== perfil.id) {
      await supabase.auth.signOut().catch(() => undefined);
      return {
        error:
          "La sesión generada no corresponde a la cuenta verificada. Inténtalo de nuevo.",
      };
    }

    destino = obtenerRutaInicioPorRol(perfil.rol, perfil.esComite);
  } catch {
    return {
      error:
        "Ocurrió un error inesperado al iniciar sesión. Inténtalo de nuevo en unos segundos.",
    };
  }

  if (!destino) {
    return {
      error: "No fue posible determinar la página de inicio de tu cuenta.",
    };
  }

  redirect(destino);
}

export async function logoutAction(): Promise<never> {
  const supabase = await createServerSupabaseClient().catch(() => null);
  if (supabase) {
    await supabase.auth.signOut().catch(() => undefined);
  }

  redirect("/");
}
