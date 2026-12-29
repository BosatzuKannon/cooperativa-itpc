import { z } from "zod";

import { obtenerCuotaMensual } from "../calculations";
import { TIPOS_APORTE } from "../types";
import {
  anioSchema,
  fechaIsoOpcionalSchema,
  mesSchema,
  montoCOPPositivoOpcionalSchema,
  montoCOPPositivoSchema,
  textoOpcionalSchema,
  uuidSchema,
} from "./common";

export const registrarAportesMensualesSchema = z
  .object({
    anio: anioSchema,
    mes: mesSchema,
    socio_ids: z
      .array(
        uuidSchema,
        "La lista de socios seleccionados debe ser un arreglo de identificadores válidos.",
      )
      .min(1, "Debes seleccionar al menos un socio para registrar sus aportes.")
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "La selección contiene socios repetidos; cada socio solo puede registrarse una vez.",
      ),
    monto: montoCOPPositivoOpcionalSchema,
  })
  .transform((datos) => ({
    ...datos,
    monto: datos.monto ?? obtenerCuotaMensual(datos.anio),
  }));

export type RegistrarAportesMensualesDatos = z.infer<
  typeof registrarAportesMensualesSchema
>;

export const registrarAporteIndividualSchema = z.object({
  socio_id: uuidSchema,
  anio: anioSchema,
  mes: mesSchema,
  tipo: z
    .enum(
      TIPOS_APORTE,
      "El tipo de aporte debe ser MENSUAL, IGUALACION o LIQUIDACION.",
    )
    .default("MENSUAL"),
  monto: montoCOPPositivoSchema,
  fecha_pago: fechaIsoOpcionalSchema,
  observaciones: textoOpcionalSchema(500, "Las observaciones"),
});

export type RegistrarAporteIndividualDatos = z.infer<
  typeof registrarAporteIndividualSchema
>;
