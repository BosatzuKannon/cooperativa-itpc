import { z } from "zod";

import {
  ANIO_INICIO_COOPERATIVA,
  TASA_INTERES_MENSUAL_DEFECTO,
} from "../calculations";

export const cedulaSchema = z
  .string("La cédula es obligatoria y debe ser un texto numérico.")
  .trim()
  .regex(
    /^\d{5,15}$/,
    "La cédula debe contener solo números y tener entre 5 y 15 dígitos.",
  );

export const pinSchema = z.preprocess(
  (valor) => (typeof valor === "string" ? valor.trim() : valor),
  z
    .string("El PIN es obligatorio y debe contener 4 dígitos numéricos.")
    .regex(/^\d{4}$/, "El PIN debe tener exactamente 4 dígitos numéricos."),
);

export const pinOpcionalSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return undefined;
    if (typeof valor === "string") {
      const limpio = valor.trim();
      return limpio === "" ? undefined : limpio;
    }
    return valor;
  },
  z
    .string("El PIN debe ser texto de 4 dígitos.")
    .regex(/^\d{4}$/, "El PIN debe tener exactamente 4 dígitos numéricos.")
    .optional(),
);

export const uuidSchema = z.uuid(
  "El identificador (UUID) es obligatorio y debe tener un formato válido.",
);

function preprocessEntero(valor: unknown, defecto?: number): unknown {
  if (valor === undefined || valor === null) {
    return defecto;
  }
  if (typeof valor === "string") {
    const limpio = valor.trim();
    if (limpio === "") return defecto;
    if (/^-?\d+$/.test(limpio)) return Number(limpio);
    return Number.NaN;
  }
  return valor;
}

export const montoCOPPositivoSchema = z.preprocess(
  (valor) => preprocessEntero(valor),
  z
    .number(
      "Ingresa un monto válido en pesos colombianos: debe ser un número entero mayor que cero.",
    )
    .int("El monto debe ser un número entero válido (sin decimales).")
    .positive("El monto debe ser mayor que cero."),
);

export const montoCOPPositivoOpcionalSchema = z.preprocess(
  (valor) => preprocessEntero(valor, undefined),
  z
    .number("El monto debe ser un número entero válido en pesos colombianos.")
    .int("El monto debe ser un número entero (sin decimales).")
    .positive("El monto debe ser mayor que cero.")
    .optional(),
);

export const montoCOPNoNegativoConDefectoCeroSchema = z.preprocess(
  (valor) => preprocessEntero(valor, 0),
  z
    .number("El monto debe ser un número entero válido en pesos colombianos.")
    .int("El monto debe ser un número entero (sin decimales).")
    .min(0, "El monto no puede ser negativo."),
);

export const tasaInteresMensualSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) {
      return TASA_INTERES_MENSUAL_DEFECTO;
    }
    if (typeof valor === "string") {
      const limpio = valor.trim();
      if (limpio === "") return TASA_INTERES_MENSUAL_DEFECTO;
      if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpio)) return Number.NaN;
      return Number(limpio);
    }
    return valor;
  },
  z
    .number(
      "La tasa de interés mensual debe ser un número válido con máximo dos decimales.",
    )
    .min(0, "La tasa de interés mensual no puede ser negativa.")
    .max(999.99, "La tasa de interés mensual no puede superar 999.99 %.")
    .refine(
      (valor) => Math.abs(valor * 100 - Math.round(valor * 100)) < 1e-6,
      "La tasa de interés mensual admite máximo dos decimales.",
    ),
);

function esFechaCalendarioValida(texto: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!match) return false;
  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  if (anio < 1900 || anio > 2100) return false;
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

export const fechaIsoOpcionalSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return undefined;
    if (typeof valor === "string") {
      const limpio = valor.trim();
      return limpio === "" ? undefined : limpio;
    }
    return valor;
  },
  z
    .string("La fecha debe ser texto con formato AAAA-MM-DD.")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener el formato AAAA-MM-DD.")
    .refine(
      (valor) => esFechaCalendarioValida(valor),
      "La fecha ingresada no corresponde a una fecha válida del calendario.",
    )
    .optional(),
);

export const nombreCompletoSchema = z.preprocess(
  (valor) => (typeof valor === "string" ? valor.trim() : valor),
  z
    .string("El nombre completo es obligatorio.")
    .min(3, "El nombre completo debe tener al menos 3 caracteres.")
    .max(150, "El nombre completo no puede superar 150 caracteres."),
);

export const nombreCompletoOpcionalSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return undefined;
    if (typeof valor === "string") {
      const limpio = valor.trim();
      return limpio === "" ? undefined : limpio;
    }
    return valor;
  },
  z
    .string("El nombre completo debe ser texto.")
    .min(3, "El nombre completo debe tener al menos 3 caracteres.")
    .max(150, "El nombre completo no puede superar 150 caracteres.")
    .optional(),
);

export function textoOpcionalSchema(
  maximoCaracteres: number,
  etiqueta = "El texto",
) {
  return z.preprocess(
    (valor) => {
      if (valor === undefined || valor === null) return null;
      if (typeof valor === "string") {
        const limpio = valor.trim();
        return limpio === "" ? null : limpio;
      }
      return valor;
    },
    z
      .string(`${etiqueta} debe ser texto válido.`)
      .max(
        maximoCaracteres,
        `${etiqueta} no puede superar ${maximoCaracteres} caracteres.`,
      )
      .nullable(),
  );
}

export const telefonoOpcionalSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return null;
    if (typeof valor === "string") {
      const limpio = valor.replace(/[\s()-]/g, "");
      return limpio === "" ? null : limpio;
    }
    return valor;
  },
  z
    .string("El teléfono debe ser texto numérico.")
    .regex(
      /^\+?\d{7,15}$/,
      "El teléfono debe tener entre 7 y 15 dígitos numéricos (puede incluir prefijo internacional +).",
    )
    .nullable(),
);

export const emailOpcionalSchema = z.preprocess(
  (valor) => {
    if (valor === undefined || valor === null) return null;
    if (typeof valor === "string") {
      const limpio = valor.trim().toLowerCase();
      return limpio === "" ? null : limpio;
    }
    return valor;
  },
  z
    .email("El correo electrónico no tiene un formato válido.")
    .max(254, "El correo electrónico no puede superar 254 caracteres.")
    .nullable(),
);

export const anioSchema = z.preprocess(
  (valor) => preprocessEntero(valor),
  z
    .number("El año debe ser un número entero válido.")
    .int("El año debe ser un número entero.")
    .min(
      ANIO_INICIO_COOPERATIVA,
      `El año no puede ser anterior a ${ANIO_INICIO_COOPERATIVA}.`,
    )
    .max(2100, "El año no puede ser superior a 2100."),
);

export const mesSchema = z.preprocess(
  (valor) => preprocessEntero(valor),
  z
    .number("El mes debe ser un número entero entre 1 y 12.")
    .int("El mes debe ser un número entero entre 1 y 12.")
    .min(1, "El mes debe estar entre 1 y 12.")
    .max(12, "El mes debe estar entre 1 y 12."),
);
