import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  Res,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FastifyReply } from 'fastify';
import { memoryStorage } from 'fastify-multer';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { userType } from '../constants/user';
import { customHttpCode } from '../helpers/util';
import { FastifyFileInterceptor } from '../interceptors/fastify-file-interceptor';
import { FastifyFilesInterceptor } from '../interceptors/fastify-files-interceptor';
import { IUserInfo } from '../interfaces/IUserInfo';
import { LibraryService } from './library.service';

const AdminLibrary = () => UseGuards(JwtAuthGuard, RolesGuard);

@ApiTags('Library')
@ApiBearerAuth()
@Controller({ path: 'library', version: ['1'] })
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('root')
  async root(@Res() res, @Request() req) {
    return customHttpCode(res, await this.library.root(req.user as IUserInfo));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('items')
  async list(@Res() res, @Query() query, @Request() req) {
    return customHttpCode(res, await this.library.list(req.user as IUserInfo, query || {}));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('deleted/count')
  async deletedCount(@Res() res, @Request() req) {
    return customHttpCode(res, await this.library.deletedCount(req.user as IUserInfo));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('search')
  async search(@Res() res, @Query() query, @Request() req) {
    return customHttpCode(res, await this.library.search(req.user as IUserInfo, query || {}));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('activity')
  async activity(@Res() res, @Query('itemId') itemId: string, @Request() req) {
    return customHttpCode(res, await this.library.activity(req.user as IUserInfo, itemId ? Number(itemId) : undefined));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('storage')
  async storage(@Res() res, @Request() req) {
    return customHttpCode(res, await this.library.storageUsage(req.user as IUserInfo));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('settings')
  async settings(@Res() res, @Request() req) {
    return customHttpCode(res, await this.library.settings(req.user as IUserInfo));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Patch('settings')
  async updateSettings(
    @Res() res,
    @Body() body: {
      maxFileMb?: number;
      storageQuotaBytes?: number;
      allowedTypes?: string[];
      deletedRetention?: string;
      reset?: boolean;
    },
    @Request() req,
  ) {
    return customHttpCode(res, await this.library.updateSettings(req.user as IUserInfo, body || {}));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('folders')
  async createFolder(@Res() res, @Body() body: { parentId?: number; name?: string }, @Request() req) {
    return customHttpCode(res, await this.library.createFolder(req.user as IUserInfo, body || {}));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('from-field-photo')
  async copyFieldPhoto(@Res() res, @Body() body: { photoId?: number }, @Request() req) {
    return customHttpCode(res, await this.library.copyFieldPhoto(req.user as IUserInfo, Number(body?.photoId)));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('from-report')
  async copyReport(
    @Res() res,
    @Body() body: { reportId?: number; fileName?: string },
    @Request() req,
  ) {
    return customHttpCode(
      res,
      await this.library.copyUserTaskReport(req.user as IUserInfo, Number(body?.reportId), body?.fileName),
    );
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('files')
  @UseInterceptors(FastifyFilesInterceptor('files', 40, { storage: memoryStorage() }))
  async upload(
    @Res() res,
    @UploadedFiles() files: any[],
    @Body() body: { parentId?: string },
    @Request() req,
  ) {
    return customHttpCode(
      res,
      await this.library.uploadFiles(req.user as IUserInfo, Number(body?.parentId), files || []),
    );
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('items/move')
  async move(@Res() res, @Body() body: { ids?: number[]; destinationId?: number }, @Request() req) {
    return customHttpCode(
      res,
      await this.library.move(req.user as IUserInfo, (body?.ids || []).map(Number), Number(body?.destinationId)),
    );
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('items/copy')
  async copy(@Res() res, @Body() body: { ids?: number[]; destinationId?: number }, @Request() req) {
    return customHttpCode(
      res,
      await this.library.copy(req.user as IUserInfo, (body?.ids || []).map(Number), Number(body?.destinationId)),
    );
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('items/delete')
  async softDelete(@Res() res, @Body() body: { ids?: number[] }, @Request() req) {
    return customHttpCode(res, await this.library.softDelete(req.user as IUserInfo, (body?.ids || []).map(Number)));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('items/restore')
  async restore(
    @Res() res,
    @Body() body: { ids?: number[]; destinationId?: number; conflictAction?: string },
    @Request() req,
  ) {
    return customHttpCode(
      res,
      await this.library.restore(
        req.user as IUserInfo,
        (body?.ids || []).map(Number),
        body?.destinationId ? Number(body.destinationId) : undefined,
        body?.conflictAction,
      ),
    );
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('items/permanent-delete')
  async permanentDelete(@Res() res, @Body() body: { ids?: number[]; confirm?: boolean }, @Request() req) {
    return customHttpCode(
      res,
      await this.library.permanentDelete(req.user as IUserInfo, (body?.ids || []).map(Number), !!body?.confirm),
    );
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('deleted/empty')
  async emptyDeleted(@Res() res, @Body() body: { confirm?: boolean }, @Request() req) {
    return customHttpCode(res, await this.library.emptyDeleted(req.user as IUserInfo, !!body?.confirm));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('items/:id')
  async getOne(@Res() res, @Param('id', ParseIntPipe) id: number, @Request() req) {
    return customHttpCode(res, await this.library.getOne(req.user as IUserInfo, id));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Patch('items/:id')
  async rename(@Res() res, @Param('id', ParseIntPipe) id: number, @Body() body: { name?: string }, @Request() req) {
    return customHttpCode(res, await this.library.rename(req.user as IUserInfo, id, body?.name || ''));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('items/:id/versions')
  @UseInterceptors(FastifyFileInterceptor('file', { storage: memoryStorage() }))
  async addVersion(
    @Res() res,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: any,
    @Request() req,
  ) {
    return customHttpCode(res, await this.library.addVersion(req.user as IUserInfo, id, file));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('items/:id/versions')
  async versions(@Res() res, @Param('id', ParseIntPipe) id: number, @Request() req) {
    return customHttpCode(res, await this.library.versions(req.user as IUserInfo, id));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Post('items/:id/open')
  async open(@Res() res, @Param('id', ParseIntPipe) id: number, @Request() req) {
    return customHttpCode(res, await this.library.openInDesktop(req.user as IUserInfo, id));
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('items/:id/download')
  async download(@Res() reply: FastifyReply, @Param('id', ParseIntPipe) id: number, @Request() req) {
    return this.sendFile(reply, req.user as IUserInfo, id, false);
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('items/:id/preview')
  async preview(@Res() reply: FastifyReply, @Param('id', ParseIntPipe) id: number, @Request() req) {
    return this.sendFile(reply, req.user as IUserInfo, id, true);
  }

  @AdminLibrary()
  @Roles(userType.ADMIN)
  @Get('items/:id/zip')
  async zip(@Res() reply: FastifyReply, @Param('id', ParseIntPipe) id: number, @Request() req) {
    try {
      const file = await this.library.zipFolder(req.user as IUserInfo, id);
      reply.header('Content-Type', 'application/zip');
      reply.header('Content-Disposition', contentDisposition(file.name));
      reply.header('Cache-Control', 'private, no-store');
      return reply.send(file.buffer);
    } catch (error) {
      return reply.status(400).send({ code: 22, message: (error as Error).message || 'Download failed' });
    }
  }

  private async sendFile(reply: FastifyReply, user: IUserInfo, id: number, preview: boolean) {
    try {
      const file = await this.library.readFile(user, id, preview);
      reply.header('Content-Type', file.mimeType);
      reply.header('Content-Disposition', contentDisposition(file.name, preview));
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(file.buffer);
    } catch (error) {
      return reply.status(400).send({ code: 22, message: (error as Error).message || 'File not found' });
    }
  }
}

function contentDisposition(name: string, inline = false): string {
  const safe = String(name || 'file').replace(/["\r\n]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${safe}"`;
}
