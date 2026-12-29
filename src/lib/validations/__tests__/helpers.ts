import { expect } from "vitest";
import type { z } from "zod";

const PATRON_INGLES_POR_DEFECTO =
  /Invalid input|Invalid string|Invalid UUID|Invalid email|Too (small|big)|Expected |Required|must match pattern|received /i;

export function esperarFalloEnEspanol(
  schema: z.ZodType,
  datos: unknown,
): string[] {
  const resultado = schema.safeParse(datos);
  expect(resultado.success).toBe(false);
  if (resultado.success) {
    throw new Error("Se esperaba un fallo de validación y la entrada fue aceptada.");
  }

  const mensajes = resultado.error.issues.map((issue) => issue.message);
  expect(mensajes.length).toBeGreaterThan(0);
  for (const mensaje of mensajes) {
    expect(mensaje).not.toMatch(PATRON_INGLES_POR_DEFECTO);
    expect(/[a-záéíóúñ]/i.test(mensaje)).toBe(true);
  }
  return mensajes;
}
