import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const CreateTopicCategorySchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên loại đề tài').max(255),
  code: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mã loại đề tài')
    .max(50)
    .transform((val) => val.toUpperCase()),
  description: z.string().trim().max(1000).optional(),
});

export class CreateTopicCategoryDto extends createZodDto(
  CreateTopicCategorySchema,
) {}
