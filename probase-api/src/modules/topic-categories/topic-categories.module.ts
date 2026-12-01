import { Module } from '@nestjs/common';
import { TopicCategoriesController } from './topic-categories.controller';
import { TopicCategoriesService } from './topic-categories.service';

@Module({
  controllers: [TopicCategoriesController],
  providers: [TopicCategoriesService],
  exports: [TopicCategoriesService],
})
export class TopicCategoriesModule {}
