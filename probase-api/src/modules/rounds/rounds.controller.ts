import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Role } from '../../../generated/prisma/client';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { RequestUser } from '../auth/guards/roles.guard';
import { RequirePermissions } from '../permissions/require-permissions.decorator';
import { SystemPermission } from '../permissions/permissions.constants';
import {
  EligibleImportMappingRequestDto,
  ReanalyzeEligibleImportDto,
} from './dto/eligible-import.dto';
import { AddEligibleStudentDto } from './dto/add-eligible-student.dto';
import { BulkRemoveEligibleDto } from './dto/bulk-remove-eligible.dto';
import { ExtendRoundDto } from './dto/extend-round.dto';
import { QueryEligibleStudentsDto } from './dto/query-eligible-students.dto';
import { QueryRoundsDto } from './dto/query-rounds.dto';
import { SetRequirementsDto } from './dto/set-requirements.dto';
import { UnlockRoundDto } from './dto/unlock-round.dto';
import { UpdateLecturerQuotaDto } from './dto/update-lecturer-quota.dto';
import { UpdateRoundDto } from './dto/update-round.dto';
import { EligibleStudentsService } from './eligible-students.service';
import { RequirementsService } from './requirements.service';
import { RoundsService } from './rounds.service';

@Controller('rounds')
export class RoundsController {
  constructor(
    private readonly roundsService: RoundsService,
    private readonly requirements: RequirementsService,
    private readonly eligibleStudents: EligibleStudentsService,
  ) {}

  @Get()
  findAll(
    @Query() query: QueryRoundsDto,
    @GetUser('id') userId: number,
    @GetUser('role') role: Role,
  ) {
    return this.roundsService.findAll(query, userId, role);
  }

  @Roles('STUDENT')
  @Get('eligibility/my-status')
  getMyEligibilityStatus(@GetUser('id') userId: number) {
    return this.eligibleStudents.getStudentEligibilityStatus(userId);
  }

  @Roles('ADMIN', 'GVCN', 'LECTURER')
  @Get(':id/capacity')
  getRoundCapacity(@Param('id', ParseIntPipe) id: number) {
    return this.roundsService.getRoundCapacity(id);
  }

  @RequirePermissions(
    SystemPermission.TOPIC_REGISTRY,
    SystemPermission.TOPIC_REVIEW_DEPT,
  )
  @Patch(':id/lecturers/:lecturerId/quota')
  updateLecturerQuota(
    @Param('id', ParseIntPipe) roundId: number,
    @Param('lecturerId', ParseIntPipe) lecturerId: number,
    @Body() dto: UpdateLecturerQuotaDto,
    @GetUser() user: RequestUser,
  ) {
    return this.roundsService.updateLecturerQuota(
      roundId,
      lecturerId,
      dto,
      user,
    );
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.roundsService.findOne(id);
  }

  @RequirePermissions(
    SystemPermission.TOPIC_REGISTRY,
    SystemPermission.TOPIC_REVIEW_DEPT,
  )
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRoundDto) {
    return this.roundsService.update(id, dto);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/extend')
  extend(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ExtendRoundDto,
    @GetUser('id') userId: number,
  ) {
    return this.roundsService.extend(id, dto, userId);
  }

  @Get(':id/requirements')
  findRequirements(@Param('id', ParseIntPipe) id: number) {
    return this.requirements.findForRound(id);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Put(':id/requirements')
  setRequirements(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetRequirementsDto,
    @GetUser('id') userId: number,
  ) {
    return this.requirements.setForRound(id, dto, userId);
  }

  @RequirePermissions(
    SystemPermission.TOPIC_REGISTRY,
    SystemPermission.STUDENT_ALLOCATION,
  )
  @Post(':id/unlock')
  unlock(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UnlockRoundDto,
    @GetUser('id') userId: number,
  ) {
    return this.roundsService.unlock(id, dto, userId);
  }

  // ── Eligible Students Management (BR-02) ───────────────────

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Get(':id/eligible-students/template')
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @Header(
    'Content-Disposition',
    'attachment; filename="Mau_DS_SV_Du_Dieu_Kien.xlsx"',
  )
  async downloadTemplate(@Param('id', ParseIntPipe) id: number) {
    const buffer = await this.eligibleStudents.getTemplate(id);
    return new StreamableFile(buffer);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/eligible-students/import')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  importEligibleStudents(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile(new ParseFilePipe({ validators: [], fileIsRequired: true }))
    file: Express.Multer.File,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.importFile(id, file, userId);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/eligible-students/import/parse')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  parseEligibleStudentsImport(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile(new ParseFilePipe({ validators: [], fileIsRequired: true }))
    file: Express.Multer.File,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.parseImport(id, file, userId);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/eligible-students/import/reanalyze')
  @HttpCode(HttpStatus.OK)
  reanalyzeEligibleStudentsImport(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReanalyzeEligibleImportDto,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.reanalyzeSession(id, dto, userId);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/eligible-students/import/preview')
  @HttpCode(HttpStatus.OK)
  previewEligibleStudentsImport(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EligibleImportMappingRequestDto,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.previewImport(id, dto, userId);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/eligible-students/import/commit')
  @HttpCode(HttpStatus.OK)
  commitEligibleStudentsImport(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EligibleImportMappingRequestDto,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.commitImport(id, dto, userId);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/eligible-students')
  addEligibleStudent(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddEligibleStudentDto,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.addEligible(id, dto, userId);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Get(':id/eligible-students')
  listEligibleStudents(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: QueryEligibleStudentsDto,
  ) {
    return this.eligibleStudents.listEligible(id, query);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Post(':id/eligible-students/bulk-delete')
  @HttpCode(HttpStatus.OK)
  bulkRemoveEligibleStudents(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: BulkRemoveEligibleDto,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.bulkRemoveEligible(id, dto.studentIds, userId);
  }

  @RequirePermissions(SystemPermission.TOPIC_REGISTRY)
  @Delete(':id/eligible-students/:studentId')
  removeEligibleStudent(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @GetUser('id') userId: number,
  ) {
    return this.eligibleStudents.removeEligible(id, studentId, userId);
  }
}
