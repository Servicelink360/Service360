import { Request, Body, Controller, Get, UseGuards, Post, Put, Query, Param, Res, Patch, Delete, ForbiddenException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { IUserInfo } from 'src/interfaces/IUserInfo';
import { ChangePasswordAdminDto, ChangePasswordDto } from './dto/change-password.dto';
import { ChangeProfileDto } from './dto/change-profile.dto';
import { UsersService } from './users.service';
import { customHttpCode } from 'src/helpers/util'
import { GetUsersDto } from './dto/get-users.dto';
import { IErrorData } from 'src/interfaces/IErrorData';
import { userType } from '../constants/user';
import { ChangeStatusDto } from './dto/change-status.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UpdateCustomerNotificationDto } from './dto/update-customer-notification.dto';

const AdminOnly = () => UseGuards(JwtAuthGuard, RolesGuard);

@Controller({
    path: 'users',
    version: ['1'],
})
export class UsersController {
    constructor(private readonly userService: UsersService) { }

    private assertAdmin(user: IUserInfo) {
        if (+user?.type !== userType.ADMIN) {
            throw new ForbiddenException('Admin only');
        }
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Get("staff-rating-options")
    async listStaffRatingOptions(@Res() res, @Request() req) {
        this.assertAdmin(req.user as IUserInfo);
        return customHttpCode(res, await this.userService.listStaffRatingOptions());
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Post("staff-rating-options")
    async addStaffRatingOption(@Res() res, @Request() req, @Body() body: { label?: string }) {
        this.assertAdmin(req.user as IUserInfo);
        return customHttpCode(res, await this.userService.addStaffRatingOption(body?.label));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Delete("staff-rating-options/:id")
    async removeStaffRatingOption(@Res() res, @Request() req, @Param('id') id: string) {
        this.assertAdmin(req.user as IUserInfo);
        return customHttpCode(res, await this.userService.removeStaffRatingOption(+id));
    }

    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiTags("Users")
    @Get("profile")
    async profile(@Res() res, @Request() req) {
        const user: IUserInfo = req.user;
        return customHttpCode(res, await this.userService.profile(user.userId));
    }
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiTags("Users")
    @Put("changeProfile")
    async changeProfile(@Res() res, @Request() req, @Body() body: ChangeProfileDto): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        return customHttpCode(res, await this.userService.changeProfile(user.userId, body));
    }

    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @Put("changePassword")
    @ApiTags("Users")
    async changePassword(@Res() res, @Request() req, @Body() body: ChangePasswordDto): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        return customHttpCode(res, await this.userService.changePassword(user, body));
    }

    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiTags("Users")
    @Put("notificationSettings")
    async updateNotificationSettings(
        @Res() res,
        @Request() req,
        @Body() body: UpdateCustomerNotificationDto,
    ): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        return customHttpCode(res, await this.userService.updateCustomerNotificationSettings(user.userId, body));
    }



    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Post("createUser")
    @ApiTags("Users")
    async createUser(@Res() res, @Request() req, @Body() body: CreateUserDto): Promise<IErrorData> {
        const user = req.user as IUserInfo;
        this.assertAdmin(user);
        // Force STAFF — ignore body.type elevation
        return customHttpCode(res, await this.userService.create(user, body, { forceType: userType.STAFF }));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Get()
    @ApiTags("Admins")
    async getAll(@Res() res, @Request() req, @Query() body: GetUsersDto): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.getAll(user, body));
    }

    /** Deleted-tab badge: GET users/deleted/count?type=1|2|3 */
    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Get("deleted/count")
    @ApiTags("Admins")
    async deletedCount(@Res() res, @Request() req, @Query('type') type?: string): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.countDeletedTab(user, type ? +type : undefined));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Post()
    @ApiTags("Admins")
    async create(@Res() res, @Request() req, @Body() body: CreateUserDto): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        const forceType = +body?.type === userType.STAFF ? userType.STAFF : undefined;
        return customHttpCode(res, await this.userService.create(user, body, forceType ? { forceType } : {}));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Patch(":id/restore")
    @ApiTags("Admins")
    async restore(@Res() res, @Request() req, @Param('id') id: string): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.restore(user, +id));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Patch(":id")
    @ApiTags("Admins")
    async update(@Res() res, @Request() req, @Param('id') id: string, @Body() body: UpdateUserDto): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.update(user, +id, body));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Put("changeStatus/:userId")
    @ApiTags("Admins")
    async changeStatus(@Res() res, @Request() req, @Param("userId") userId: number, @Body() body: ChangeStatusDto): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.changeStatus(+userId, +body.status));
    }


    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Put("resetPassword")
    @ApiTags("Admins")
    async resetPassword(@Res() res, @Request() req, @Body() body: ChangePasswordAdminDto): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.changePasswordAdmin(body));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Post("updateUserRole")
    @ApiTags("Users")
    async updateUserRole(@Res() res, @Request() req, @Body() body: UpdateUserRoleDto): Promise<IErrorData> {
        this.assertAdmin(req.user as IUserInfo);
        return customHttpCode(res, await this.userService.updateUserRole(body));
    }

    @Delete(":id")
    @ApiTags("Users")
    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    async delete(@Res() res, @Request() req, @Param('id') id: string): Promise<IErrorData> {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.delete(user, +id));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Post(':id/duplicate-customer')
    @ApiTags('Admins')
    async duplicateCustomer(@Res() res, @Request() req, @Param('id') id: string) {
        const user: IUserInfo = req.user;
        this.assertAdmin(user);
        return customHttpCode(res, await this.userService.duplicateCustomer(user, +id));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Post(':id/repair-customer')
    @ApiTags('Admins')
    async repairCustomer(@Res() res, @Request() req, @Param('id') id: string) {
        this.assertAdmin(req.user as IUserInfo);
        return customHttpCode(res, await this.userService.repairCustomerAccount(+id));
    }

    @AdminOnly()
    @Roles(userType.ADMIN)
    @ApiBearerAuth()
    @Post('sync-customer-profiles')
    @ApiTags('Admins')
    async syncAllCustomers(@Res() res, @Request() req) {
        this.assertAdmin(req.user as IUserInfo);
        return customHttpCode(res, await this.userService.syncAllCustomerProfiles());
    }

}


