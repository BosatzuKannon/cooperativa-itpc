import { z } from "zod";

import { MODALIDADES_PAGO_IGUALACION } from "../types";
import {
  cedulaSchema,
  emailOpcionalSchema,
  fechaIsoOpcionalSchema,
  montoCOPPositivoSchema,
  nombreCompletoSchema,
  pinSchema,
  telefonoOpcionalSchema,
  textoOpcionalSchema,
  uuidSchema,
} from "./common";

export const registrarIngresoSocioSchema = z.object({
  nombre_completo: nombreCompletoSchema,
  identificacion: cedulaSchema,
  telefono: telefonoOpcionalSchema,
  email: emailOpcionalSchema,
  pin: pinSchema,
  modalidad_pago: z.enum(
    MODALIDADES_PAGO_IGUALACION,
    "La modalidad de pago debe ser CONTADO (de contado) o CUOTAS_IGUALACION (en cuotas de igualación).",
  ),
  monto_igualacion_esperado: montoCOPPositivoSchema,
  fecha_ingreso: fechaIsoOpcionalSchema,
  observaciones: textoOpcionalSchema(500, "Las observaciones"),
});

export type RegistrarIngresoSocioDatos = z.infer<
  typeof registrarIngresoSocioSchema
>;

export const retirarSocioSchema = z.object({
  socio_id: uuidSchema,
  observaciones: textoOpcionalSchema(500, "Las observaciones"),
});

export type RetirarSocioDatos = z.infer<typeof retirarSocioSchema>;

export const toggleComiteSchema = z.object({
  perfil_id: uuidSchema,
  es_comite: z.boolean(
    "El indicador de pertenencia al comité (es_comite) debe ser verdadero o falso.",
  ),
});

export type ToggleComiteDatos = z.infer<typeof toggleComiteSchema>;
