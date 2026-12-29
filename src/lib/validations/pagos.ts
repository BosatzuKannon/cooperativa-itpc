import { z } from "zod";

import {
  fechaIsoOpcionalSchema,
  montoCOPNoNegativoConDefectoCeroSchema,
  textoOpcionalSchema,
  uuidSchema,
} from "./common";

export const registrarPagoPrestamoSchema = z
  .object({
    prestamo_id: uuidSchema,
    abono_capital: montoCOPNoNegativoConDefectoCeroSchema,
    pago_intereses: montoCOPNoNegativoConDefectoCeroSchema,
    fecha_pago: fechaIsoOpcionalSchema,
    periodo_interes: textoOpcionalSchema(60, "El período de intereses"),
    observaciones: textoOpcionalSchema(500, "Las observaciones"),
  })
  .superRefine((datos, ctx) => {
    if (datos.abono_capital === 0 && datos.pago_intereses === 0) {
      ctx.addIssue({
        code: "custom",
        message:
          "Debes registrar un abono a capital o un pago de intereses mayor que cero.",
        path: ["abono_capital"],
      });
    }
  });

export type RegistrarPagoPrestamoDatos = z.infer<
  typeof registrarPagoPrestamoSchema
>;
