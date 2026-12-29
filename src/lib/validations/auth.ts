import { z } from "zod";

import { requierePin } from "../calculations";
import type { RolUsuario } from "../types";
import { cedulaSchema, pinOpcionalSchema, pinSchema } from "./common";

export { cedulaSchema, pinSchema };

export const loginSchema = z.object({
  identificacion: cedulaSchema,
  pin: pinOpcionalSchema,
});

export type LoginDatos = z.infer<typeof loginSchema>;

/**
 * Construye el esquema de login según el rol devuelto por checkCedulaAction:
 * - USUARIO: solo cédula (PIN opcional).
 * - SOCIO y ADMIN: cédula + PIN obligatorio de 4 dígitos.
 */
export function crearLoginSchemaPorRol(rol: RolUsuario) {
  return loginSchema.superRefine((datos, ctx) => {
    if (requierePin(rol) && datos.pin === undefined) {
      ctx.addIssue({
        code: "custom",
        message:
          "Debes ingresar tu PIN de 4 dígitos para iniciar sesión como socio o administrador.",
        path: ["pin"],
      });
    }
  });
}

export const pinConfirmacionSchema = z
  .object({
    pin: pinSchema,
    confirmarPin: pinSchema,
  })
  .refine((datos) => datos.pin === datos.confirmarPin, {
    message: "El PIN de confirmación no coincide con el PIN ingresado.",
    path: ["confirmarPin"],
  });

export type PinConfirmacionDatos = z.infer<typeof pinConfirmacionSchema>;
