import { z } from "zod";

import { VOTOS_COMITE } from "../types";
import {
  cedulaSchema,
  fechaIsoOpcionalSchema,
  montoCOPPositivoSchema,
  nombreCompletoOpcionalSchema,
  tasaInteresMensualSchema,
  telefonoOpcionalSchema,
  textoOpcionalSchema,
  uuidSchema,
} from "./common";

export const solicitarPrestamoSchema = z.object({
  monto_solicitado: montoCOPPositivoSchema,
  motivo_solicitud: textoOpcionalSchema(500, "El motivo de la solicitud"),
});

export type SolicitarPrestamoDatos = z.infer<typeof solicitarPrestamoSchema>;

const uuidOpcionalLimpioSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return undefined;
    if (typeof valor === "string") {
      const limpio = valor.trim();
      return limpio === "" ? undefined : limpio;
    }
    return valor;
  },
  uuidSchema.optional(),
);

const cedulaOpcionalLimpiaSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return undefined;
    if (typeof valor === "string") {
      const limpio = valor.trim();
      return limpio === "" ? undefined : limpio;
    }
    return valor;
  },
  cedulaSchema.optional(),
);

export const crearPrestamoRequestSchema = z.object({
  monto_solicitado: montoCOPPositivoSchema,
  motivo_solicitud: textoOpcionalSchema(500, "El motivo de la solicitud"),
  tasa_interes_mensual: tasaInteresMensualSchema,
  socio_id: uuidOpcionalLimpioSchema,
  identificacion: cedulaOpcionalLimpiaSchema,
});

export type CrearPrestamoRequestDatos = z.infer<
  typeof crearPrestamoRequestSchema
>;

export const votarPrestamoSchema = z.object({
  prestamo_id: uuidSchema,
  voto: z.enum(VOTOS_COMITE, "El voto debe ser APROBADO o RECHAZADO."),
  comentario: textoOpcionalSchema(500, "El comentario del voto"),
});

export type VotarPrestamoDatos = z.infer<typeof votarPrestamoSchema>;

export const overridePrestamoSchema = z.object({
  prestamo_id: uuidSchema,
  motivo_excepcion: textoOpcionalSchema(1000, "El motivo de la excepción"),
});

export type OverridePrestamoDatos = z.infer<typeof overridePrestamoSchema>;

/**
 * Payload para crearYDesembolsarPrestamoAction (ADMIN).
 * nombre_completo es opcional en el esquema porque el ADMIN puede seleccionar un
 * prestatario existente por cédula (auto-llenado); la Server Action debe exigirlo
 * cuando buscarPersonaPorCedulaAction devuelva found = false.
 */
export const crearYDesembolsarPrestamoSchema = z.object({
  prestamo_id: uuidSchema.optional(),
  identificacion: cedulaSchema,
  nombre_completo: nombreCompletoOpcionalSchema,
  telefono: telefonoOpcionalSchema,
  monto_solicitado: montoCOPPositivoSchema,
  tasa_interes_mensual: tasaInteresMensualSchema,
  motivo_solicitud: textoOpcionalSchema(500, "El motivo de la solicitud"),
  fecha_desembolso: fechaIsoOpcionalSchema,
  observaciones: textoOpcionalSchema(500, "Las observaciones"),
});

export type CrearYDesembolsarPrestamoDatos = z.infer<
  typeof crearYDesembolsarPrestamoSchema
>;
