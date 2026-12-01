import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CreateTopicCategoryDto } from './dto/create-topic-category.dto';
import { UpdateTopicCategoryDto } from './dto/update-topic-category.dto';

const TOPIC_CATEGORY_INCLUDE = {
  _count: { select: { topics: true, topicProposals: true } },
} as const;

@Injectable()
export class TopicCategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.topicCategory.findMany({
      orderBy: { name: 'asc' },
      include: TOPIC_CATEGORY_INCLUDE,
    });
  }

  async findOne(id: number) {
    const category = await this.prisma.topicCategory.findUnique({
      where: { id },
      include: TOPIC_CATEGORY_INCLUDE,
    });

    if (!category) throw new NotFoundException('Không tìm thấy loại đề tài.');

    return category;
  }

  async create(dto: CreateTopicCategoryDto) {
    await this.checkDuplicateCode(dto.code);

    return this.prisma.topicCategory.create({
      data: {
        name: dto.name,
        code: dto.code,
        ...(dto.description !== undefined && { description: dto.description }),
      },
      include: TOPIC_CATEGORY_INCLUDE,
    });
  }

  async update(id: number, dto: UpdateTopicCategoryDto) {
    await this.findOne(id);

    if (dto.code) {
      await this.checkDuplicateCode(dto.code, id);
    }

    return this.prisma.topicCategory.update({
      where: { id },
      data: dto,
      include: TOPIC_CATEGORY_INCLUDE,
    });
  }

  async remove(id: number) {
    const category = await this.findOne(id);

    if (category._count.topics > 0 || category._count.topicProposals > 0) {
      throw new ConflictException(
        'Không thể xóa loại đề tài đang được sử dụng bởi đề tài hoặc đề xuất.',
      );
    }

    await this.prisma.topicCategory.delete({ where: { id } });

    return { message: 'Đã xóa loại đề tài thành công.' };
  }

  private async checkDuplicateCode(code: string, excludeId?: number) {
    const existing = await this.prisma.topicCategory.findUnique({
      where: { code },
    });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException(`Mã loại đề tài "${code}" đã tồn tại.`);
    }
  }
}
