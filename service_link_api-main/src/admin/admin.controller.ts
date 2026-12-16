import { Body, Controller, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UsersService } from '../users/users.service';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { IUserInfo } from '../interfaces/IUserInfo';
import * as bcrypt from 'bcrypt';
import config from '../config';

@ApiTags('Admin')
@Controller({ path: 'admin', version: ['1'] })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(userType.ADMIN)
@ApiBearerAuth()
export class AdminController {
  constructor(private readonly usersService: UsersService) {}

  @Post('update-credentials')
  async updateCredentials(
    @Request() req,
    @Body() body: { username: string; password: string },
  ) {
    const user = req.user as IUserInfo;
    if (+user?.type !== userType.ADMIN) {
      return { ...errorCode.FORBIDDEN, message: 'Admin only' };
    }
    if (!body.username || !body.password) {
      return { ...errorCode.VALIDATION_ERROR, message: 'Username and password are required.' };
    }
    const admin = await this.usersService.findAdminUser();
    if (!admin) {
      return { ...errorCode.NOT_FOUND, message: 'Admin user not found.' };
    }
    admin.username = body.username;
    admin.password = await bcrypt.hash(
      body.password + config.PASSWORD_SALT,
      parseInt(process.env.BCRYPT_SALT) || 10,
    );
    await this.usersService.saveUser(admin);
    return { ...errorCode.SUCCESS, message: 'Admin credentials updated successfully.' };
  }
}
