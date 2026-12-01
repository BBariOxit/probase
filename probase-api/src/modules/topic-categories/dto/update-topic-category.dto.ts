import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const UpdateTopicCategorySchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  code: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .transform((val) => val.toUpperCase())
    .optional(),
  description: z.string().trim().max(1000).nullable().optional(),
});

export class UpdateTopicCategoryDto extends createZodDto(
  UpdateTopicCategorySchema,
) {}
