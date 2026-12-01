import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const UpdateTopicSchema = z.object({
  projectTypeId: z.coerce.number().int().positive().optional(),
  title: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().min(1).max(3000).optional(),
  expectedOutcomes: z.string().trim().min(1).max(3000).optional(),
  maxStudents: z.coerce.number().int().min(1).max(10).optional(),
  majorId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().nullable().optional(),
  objectives: z.string().trim().max(3000).optional(),
  techStack: z.string().trim().max(255).optional(),
  status: z.enum(['DRAFT', 'PENDING_DEPARTMENT']).optional(),
});

export class UpdateTopicDto extends createZodDto(UpdateTopicSchema) {}
