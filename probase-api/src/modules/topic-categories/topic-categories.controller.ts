import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateTopicCategoryDto } from './dto/create-topic-category.dto';
import { UpdateTopicCategoryDto } from './dto/update-topic-category.dto';
import { TopicCategoriesService } from './topic-categories.service';

@Controller('topic-categories')
export class TopicCategoriesController {
  constructor(
    private readonly topicCategoriesService: TopicCategoriesService,
  ) {}

  @Get()
  findAll() {
    return this.topicCategoriesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.topicCategoriesService.findOne(id);
  }

  @Roles('ADMIN')
  @Post()
  create(@Body() dto: CreateTopicCategoryDto) {
    return this.topicCategoriesService.create(dto);
  }

  @Roles('ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTopicCategoryDto,
  ) {
    return this.topicCategoriesService.update(id, dto);
  }

  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.topicCategoriesService.remove(id);
  }
}
