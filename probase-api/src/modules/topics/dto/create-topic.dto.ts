import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const CreateTopicSchema = z.object({
  semesterId: z.coerce.number().int().positive(),
  projectTypeId: z.coerce.number().int().positive(),
  title: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên đề tài')
    .max(200, 'Tên đề tài tối đa 200 ký tự'),
  description: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mô tả đề tài')
    .max(3000, 'Mô tả tối đa 3000 ký tự'),
  expectedOutcomes: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập kết quả mong đợi')
    .max(3000, 'Yêu cầu đầu ra tối đa 3000 ký tự'),
  // If omitted, defaults to the round's maxStudentsPerTopic
  maxStudents: z.coerce.number().int().min(1).max(10).optional(),
  majorId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  objectives: z.string().trim().max(3000).optional(),
  techStack: z.string().trim().max(255).optional(),
  status: z.enum(['DRAFT', 'PENDING_DEPARTMENT']).optional(),
});

export class CreateTopicDto extends createZodDto(CreateTopicSchema) {}
