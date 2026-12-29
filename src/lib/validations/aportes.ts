import { z } from "zod";

import { obtenerCuotaMensual } from "../calculations";
import { TIPOS_APORTE, TIPOS_MOVIMIENTO_RESERVA } from "../types";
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

function preprocessMontoEnteroConSigno(valor: unknown): unknown {
  if (typeof valor === "string") {
    const limpio = valor.trim();
    return /^-?\d+$/.test(limpio) ? Number(limpio) : Number.NaN;
  }
  return valor;
}

const montoMovimientoReservaSchema = z.preprocess(
  preprocessMontoEnteroConSigno,
  z
    .number("El monto del movimiento debe ser un número entero válido en pesos colombianos.")
    .int("El monto del movimiento debe ser un número entero sin decimales.")
    .refine(
      (valor) => Number.isSafeInteger(valor),
      "El monto del movimiento está fuera del rango numérico permitido.",
    ),
);

const socioIdOpcionalNullableSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return null;
    if (typeof valor === "string") {
      const limpio = valor.trim();
      return limpio === "" ? null : limpio;
    }
    return valor;
  },
  uuidSchema.nullable(),
);

export const registrarMovimientoReservaSchema = z
  .object({
    tipo_movimiento: z.enum(
      TIPOS_MOVIMIENTO_RESERVA,
      "El tipo de movimiento del fondo de reserva debe ser APORTE, USO o AJUSTE.",
    ),
    monto: montoMovimientoReservaSchema,
    anio: anioSchema,
    socio_id: socioIdOpcionalNullableSchema,
    fecha: fechaIsoOpcionalSchema,
    observaciones: textoOpcionalSchema(500, "Las observaciones"),
  })
  .superRefine((datos, ctx) => {
    const { tipo_movimiento: tipo, monto } = datos;
    if (tipo === "APORTE" && monto <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["monto"],
        message: "El monto de un aporte al fondo de reserva debe ser mayor que cero.",
      });
    } else if (tipo === "USO" && monto <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["monto"],
        message: "El monto de un uso del fondo de reserva debe ser mayor que cero.",
      });
    } else if (tipo === "AJUSTE" && monto === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["monto"],
        message: "El monto de un ajuste al fondo de reserva no puede ser cero.",
      });
    }
  });

export type RegistrarMovimientoReservaDatos = z.infer<
  typeof registrarMovimientoReservaSchema
>;
