import { Inject, Injectable, Logger } from '@nestjs/common';
import { UserDailyJob } from './entities/user-daily-job.entity';
import { CreateUserDailyJobDto } from './dto/create-user-daily-job.dto';
import { IUserInfo } from '../interfaces/IUserInfo';
import { UserDailyJobItem } from './entities/user-daily-job-items.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { GetUserDailyJobsDto } from './dto/get-user-daily-job.dto';
import * as moment from 'moment';
import { UpdateUserDailyJobDto } from './dto/update-user-daily-job.dto';
import { Site } from '../sites/entities/site.entity';
import { distanceMetres, parseLatLng } from '../helpers/geo';
import { sumAttendanceTotalSeconds } from '../helpers/duration';
import { userType } from '../constants/user';
import { sydneyTodayRange } from '../helpers/sydney-time';

/** Client orderBy values allowed for attendance list queries. */
const ATTENDANCE_ORDER_ALLOWLIST = new Set([
  'items.id',
  'items.createdAt',
  'items.checkIn',
  'items.checkOut',
  'userDailyJob.id',
  'userDailyJob.date',
  'site.name',
  'staff.fullName',
]);

@Injectable()
export class UserDailyJobsService {
  constructor(
    @InjectRepository(UserDailyJob) private readonly userDailyJobsRepository: Repository<UserDailyJob>,
    @InjectRepository(UserDailyJobItem) private readonly userDailyJobItemRepository: Repository<UserDailyJobItem>,
    @InjectRepository(Site) private readonly sitesRepository: Repository<Site>,
    @Inject('winston') private readonly logger: Logger,
  ) { }

  private todayRange() {
    return sydneyTodayRange();
  }

  /** Attendance period bounds from check-in day (not createdAt / not forced to today). */
  private attendancePeriodBounds(startDate?: Date | string, endDate?: Date | string) {
    let start = startDate ? moment(startDate) : null;
    let end = endDate ? moment(endDate) : null;
    if (start && !start.isValid()) start = null;
    if (end && !end.isValid()) end = null;
    if (!start && !end) return null;
    if (start && end && start.isAfter(end)) {
      const swap = start;
      start = end;
      end = swap;
    }
    return {
      startDate: (start || end).clone().startOf('day').format('YYYY-MM-DD 00:00:00'),
      endDate: (end || start).clone().endOf('day').format('YYYY-MM-DD 23:59:59'),
    };
  }

  /** Load username/email/full_name for every staff id in the current result set. */
  private async loadStaffProfiles(staffIds: number[]) {
    const ids = Array.from(
      new Set(staffIds.map((id) => +id).filter((id) => id > 0)),
    );
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.userDailyJobsRepository.query(
      `SELECT id AS user_id, full_name, username, email
       FROM users WHERE id IN (${placeholders})
       ORDER BY full_name ASC`,
      ids,
    );
  }

  private staffIdsFromRows(rows: UserDailyJobItem[]) {
    return rows
      .map((item) => item.userDailyJob?.staffId)
      .filter((id): id is number => !!id);
  }

  private async validateSiteDistance(siteId: number, staffLocation?: string) {
    const site = await this.sitesRepository.findOne({ where: { id: siteId } });
    if (!site?.checkInDistance || site.checkInDistance <= 0) {
      return null;
    }
    const siteCoords = parseLatLng(site.location);
    const staffCoords = parseLatLng(staffLocation);
    if (!siteCoords || !staffCoords) {
      return {
        ...errorCode.EXCEPTION,
        message: 'Location is required to check in at this site',
      };
    }
    const metres = distanceMetres(
      siteCoords.lat,
      siteCoords.lng,
      staffCoords.lat,
      staffCoords.lng,
    );
    if (metres > site.checkInDistance) {
      return {
        ...errorCode.EXCEPTION,
        message: `You must be within ${site.checkInDistance}m of the job site to check in`,
      };
    }
    return null;
  }

  /** Any open check-in for this staff today (optionally narrowed to one site). */
  private async findOpenCheckInItem(staffId: number, siteId?: number) {
    const { startDate, endDate } = this.todayRange();
    const qb = this.userDailyJobItemRepository
      .createQueryBuilder('items')
      .innerJoinAndSelect('items.userDailyJob', 'job')
      .where('items.type = 1')
      .andWhere('items.check_out IS NULL')
      .andWhere('job.staff_id = :staffId', { staffId })
      .andWhere('job.date >= :startDate AND job.date <= :endDate', { startDate, endDate });
    if (siteId) {
      qb.andWhere('job.site_id = :siteId', { siteId });
    }
    return qb.orderBy('items.id', 'DESC').getOne();
  }

  async create(userInfo: IUserInfo, body: CreateUserDailyJobDto) {
    try {
      const staffId = userInfo.userId;
      const siteId = +body.siteId;

      if (+body.type === 1) {
        const distanceError = await this.validateSiteDistance(siteId, body.staffLocation);
        if (distanceError) return distanceError;
        // One open shift at a time — across all sites.
        const openAnywhere = await this.findOpenCheckInItem(staffId);
        if (openAnywhere) {
          return {
            ...errorCode.SHIFT_EXIST,
            message: 'Already checked in. Check out before starting another shift.',
          };
        }
      }

      return await this.userDailyJobsRepository.manager.transaction(async (manager) => {
        const jobRepo = manager.getRepository(UserDailyJob);
        const itemRepo = manager.getRepository(UserDailyJobItem);
        const { startDate, endDate } = this.todayRange();

        let data = await jobRepo
          .createQueryBuilder('user_daily_jobs')
          .andWhere(
            `user_daily_jobs.site_id = :siteId AND user_daily_jobs.staff_id = :staffId AND user_daily_jobs.date >= :startDate AND user_daily_jobs.date <= :endDate`,
            { siteId, staffId, startDate, endDate },
          )
          .getOne();
        if (data) {
          data.updatedAt = new Date();
          data.updatedBy = staffId;
        } else {
          data = new UserDailyJob();
          data.siteId = siteId;
          data.siteLocation = body.siteLocation || body.staffLocation || '';
          data.staffId = staffId;
          data.updatedBy = staffId;
          data.createdAt = new Date();
          data.updatedAt = new Date();
          data.createdBy = staffId;
          data.date = new Date();
        }
        const newItem = await jobRepo.save(data);
        if (!newItem) {
          return errorCode.EXCEPTION;
        }

        let checkInId = +body.checkInId;
        if (+body.type === 2 && !checkInId) {
          const open = await itemRepo
            .createQueryBuilder('items')
            .innerJoinAndSelect('items.userDailyJob', 'job')
            .where('items.type = 1')
            .andWhere('items.check_out IS NULL')
            .andWhere('job.staff_id = :staffId', { staffId })
            .andWhere('job.site_id = :siteId', { siteId })
            .andWhere('job.date >= :startDate AND job.date <= :endDate', { startDate, endDate })
            .orderBy('items.id', 'DESC')
            .getOne();
          checkInId = open?.id;
        }

        let checkInInfo: UserDailyJobItem | null = null;
        if (checkInId) {
          checkInInfo = await itemRepo
            .createQueryBuilder('items')
            .innerJoinAndSelect('items.userDailyJob', 'job')
            .where('items.id = :id', { id: checkInId })
            .getOne();
          if (
            !checkInInfo ||
            +checkInInfo.type !== 1 ||
            checkInInfo.checkOut ||
            checkInInfo.userDailyJob?.staffId !== staffId ||
            (+body.type === 2 && checkInInfo.userDailyJob?.siteId !== siteId)
          ) {
            return {
              ...errorCode.NOT_FOUND,
              message: 'No open check-in found for this site',
            };
          }
        }

        const nItem = new UserDailyJobItem();
        nItem.type = body.type;
        nItem.createdAt = new Date();
        if (+body.type === 1) {
          nItem.checkIn = new Date();
        }
        if (+body.type === 2) {
          if (!checkInInfo) {
            return { ...errorCode.NOT_FOUND, message: 'No open check-in found for this site' };
          }
          nItem.checkOut = new Date();
          nItem.checkIn = checkInInfo.checkIn;
          checkInInfo.checkOut = nItem.checkOut;
          await itemRepo.save(checkInInfo);
        }
        nItem.userDailyJobId = newItem.id;
        const savedItem = await itemRepo.save(nItem);

        return {
          ...errorCode.SUCCESS,
          data: {
            checkInId: +body.type === 1 ? savedItem.id : checkInInfo?.id,
            userDailyJobId: newItem.id,
            checkIn: savedItem.checkIn,
            checkOut: savedItem.checkOut,
          },
        };
      });
    } catch (error) {
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  strHours(distance) {
    const days = Math.floor(distance / (1000 * 60 * 60 * 24));
    const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
    if (days > 0) {
      return (days * 24) + hours + ":" + minutes
    }
    return hours + ":" + minutes
  }

  async findAll(userInfo: IUserInfo, body: GetUserDailyJobsDto) {
    try {
      const isStaff = userInfo?.type === userType.STAFF;
      const staffScopeId = isStaff ? userInfo.userId : (+body.staffId || 0);

      const query = this.userDailyJobItemRepository.createQueryBuilder('items')
        .leftJoinAndSelect('items.userDailyJob', 'userDailyJob')
        .andWhere('items.type=1')
        .leftJoinAndSelect('userDailyJob.site', 'site')
        .leftJoinAndSelect('userDailyJob.staff', 'staff')
      if (staffScopeId) {
        query.andWhere('userDailyJob.staff_id = :jwtStaffId', { jwtStaffId: staffScopeId });
      }
      if (+body.siteId) {
        query.andWhere("userDailyJob.siteId = :siteId", { siteId: body.siteId })
      }
      const period = this.attendancePeriodBounds(body.startDate, body.endDate);
      if (period) {
        query.andWhere(
          `COALESCE(items.checkIn, items.createdAt) >= :startDate AND COALESCE(items.checkIn, items.createdAt) <= :endDate`,
          period,
        );
      }
      if (+body.limit) {
        query.take(body.limit).skip((body.page - 1) * body.limit)
      }
      const orderBy = String(body.orderBy || '').trim();
      if (orderBy && ATTENDANCE_ORDER_ALLOWLIST.has(orderBy)) {
        query.orderBy(orderBy, body.orderValue && body.orderValue === 'ASC' ? 'ASC' : 'DESC');
      } else {
        query.orderBy(`userDailyJob.id`, 'DESC');
      }


      const result = await query.getManyAndCount();
      if (!result)
        return errorCode.EXCEPTION;

      if (body.isTotalHours && +body.isTotalHours === 1) {
        const querTotal = this.userDailyJobItemRepository.createQueryBuilder('items')
          .leftJoin('items.userDailyJob', 'userDailyJob')
          .andWhere('items.type=1')
        if (staffScopeId) {
          querTotal.andWhere('userDailyJob.staff_id = :jwtStaffId', { jwtStaffId: staffScopeId });
        }
        if (+body.siteId) {
          querTotal.andWhere("userDailyJob.siteId = :siteId", { siteId: body.siteId })
        }
        if (period) {
          querTotal.andWhere(
            `COALESCE(items.checkIn, items.createdAt) >= :startDate AND COALESCE(items.checkIn, items.createdAt) <= :endDate`,
            period,
          );
        }
        querTotal.select(['items.checkOut', 'items.checkIn'])
        const resultTotal = await querTotal.getMany();
        const totalSeconds = sumAttendanceTotalSeconds(resultTotal);
        let staff: any[] = [];
        try {
          staff = await this.loadStaffProfiles(this.staffIdsFromRows(result[0]));
        } catch (err) {
          this.logger.error(`loadStaffProfiles: ${err?.message || err}`);
        }
        return {
          ...errorCode.SUCCESS,
          data: {
            count: result[1],
            rows: result[0],
            total: totalSeconds,
            staff,
          },
        };
      }
      let staff: any[] = [];
      try {
        staff = await this.loadStaffProfiles(this.staffIdsFromRows(result[0]));
      } catch (err) {
        this.logger.error(`loadStaffProfiles: ${err?.message || err}`);
      }
      return {
        ...errorCode.SUCCESS, data: {
          count: result[1], rows: result[0], total: 0, staff,
        }
      };

    } catch (error) {
      this.logger.error(error.message);
      return { ...errorCode.EXCEPTION, message: error.message };
    }
  }


  async getUsers(body: GetUserDailyJobsDto) {
    try {
      let strSite = '';
      const params = []
      if (+body.siteId) {
        strSite = " AND user_daily_jobs.site_id =?";
        params.push(body.siteId)
      }

      if (+body.staffId) {
        strSite += " AND user_daily_jobs.staff_id =?";
        params.push(body.staffId)
      }
      const period = this.attendancePeriodBounds(body.startDate, body.endDate);
      if (period) {
        strSite += ` AND COALESCE(items.check_in, items.created_at) >= ? AND COALESCE(items.check_in, items.created_at) <= ?`;
        params.push(period.startDate, period.endDate);
      }

      const data = await this.userDailyJobsRepository.query(`
        SELECT DISTINCT user_daily_jobs.staff_id AS user_id,
          users.full_name, users.username, users.email
        FROM user_daily_job_items items
        INNER JOIN user_daily_jobs ON user_daily_jobs.id = items.user_daily_job_id
        LEFT JOIN users ON users.id = user_daily_jobs.staff_id
        WHERE items.type = 1 AND user_daily_jobs.staff_id IS NOT NULL ${strSite}
        ORDER BY users.full_name ASC
        `, params)
      return { ...errorCode.SUCCESS, data };
    } catch (error) {
      this.logger.error(error.message);
      return { ...errorCode.EXCEPTION, message: error.message };
    }
  }

  async findOne(id: number) {
    const data = await this.userDailyJobsRepository.findOne({ where: { id: id }, relations: ['items'] })
    return { ...errorCode.SUCCESS, data };
  }


  async update(userInfo: IUserInfo, id: number, body: UpdateUserDailyJobDto) {
    try {
      const data = await this.userDailyJobItemRepository.findOne({
        where: { id },
        relations: ['userDailyJob'],
      });
      if (!data) {
        return errorCode.NOT_FOUND;
      }
      if (userInfo.type === userType.STAFF && data.userDailyJob?.staffId !== userInfo.userId) {
        return { ...errorCode.EXCEPTION, message: 'Not allowed to update this attendance record' };
      }
      if (!data.checkOut) {
        const nItem = new UserDailyJobItem();
        nItem.type = 2;
        nItem.createdAt = new Date();
        nItem.checkOut = new Date();
        nItem.checkIn = data.checkIn;
        data.checkOut = nItem.checkOut;
        await this.userDailyJobItemRepository.save(data);
        nItem.userDailyJobId = data.userDailyJobId;
        await this.userDailyJobItemRepository.save(nItem);
      }

      data.checkIn = body.checkIn;
      data.checkOut = body.checkOut;
      const newItem = await this.userDailyJobItemRepository.save(data);
      if (!newItem) {
        await this.userDailyJobsRepository.update(data.userDailyJobId, { updatedAt: new Date(), updatedBy: userInfo.userId })
        return errorCode.EXCEPTION;
      }
      return errorCode.SUCCESS;
    } catch (error) {
      console.log("error", error);
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }

  async remove(userInfo: IUserInfo, id: string) {
    try {
      const data = await this.userDailyJobItemRepository.findOne({
        where: { id: +id },
        relations: ['userDailyJob'],
      });
      if (!data) {
        return errorCode.NOT_FOUND;
      }
      if (userInfo.type === userType.STAFF && data.userDailyJob?.staffId !== userInfo.userId) {
        return { ...errorCode.EXCEPTION, message: 'Not allowed to delete this attendance record' };
      }
      if (data.checkOut)
        await this.userDailyJobItemRepository.delete({ checkOut: data.checkOut, userDailyJobId: data.userDailyJobId, type: 2 });
      await this.userDailyJobItemRepository.delete(id);

      return errorCode.SUCCESS;
    } catch (error) {
      console.log("error", error);
      this.logger.error(error);
      return errorCode.EXCEPTION;
    }
  }


}
