import { BadRequestException } from "@nestjs/common";
import type { z } from "zod";

export function parseInput<T extends z.ZodType>(schema: T, body: unknown) {
  const result = schema.safeParse(body);
  if (!result.success)
    throw new BadRequestException({
      reason: "INVALID_INPUT",
      message: "Vui lòng kiểm tra các trường đã nhập.",
    });
  return result.data;
}
