import { HttpStatus } from "@nestjs/common";
import * as path from "path";
import { shouldUploadReportPdfsToS3, uploadBufferToS3 } from "../upload/s3-upload.helper";
import { getPublicRoot } from "../paths";
import { Repository } from "typeorm";
import config from "../config";
import { errorCode } from "../constants/errorCode";
import { redisKey } from "../constants/redisKey";
import { IErrorData } from "../interfaces/IErrorData";
import { User } from "../users/entities/user.entity";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const moment = require('moment');
import { PDFDocument, rgb } from 'pdf-lib'
import { userType } from '../constants/user';
import {
    applyComplianceResultTotals,
    classifyComplianceResult,
    countComplianceResultValues,
} from '../user-tasks/user-task-report-value.util';
import { momentSydney, sydneyOffsetMinutes } from './sydney-time';
import {
    buildIncidentReportHtml,
    isIncidentReportPdf,
} from './incident-report-pdf';
const sharp = require('sharp');

/** Footer / [REPORT_BY]: always Usr-{id} — never a person name or "Admin". */
function staffUserLabelFromId(id: unknown): string {
    const n = id != null ? +id : 0;
    return Number.isFinite(n) && n > 0 ? `Usr-${n}` : '';
}

function getReportPdfSubmittedByLabel(row: any): string {
    // Prefer the staff the report is for; otherwise the user who created it.
    const fromStaff = staffUserLabelFromId(row?.staffId ?? row?.staff?.id);
    if (fromStaff) return fromStaff;
    const fromCreator = staffUserLabelFromId(row?.createdBy ?? row?.createdUser?.id ?? row?.user?.id);
    if (fromCreator) return fromCreator;
    return 'Usr-0';
}

/** Australian Eastern — Australia/Sydney (DST-aware) for report PDF display. */
const REPORT_PDF_DATE_FORMAT = 'D MMM YYYY';
/** Matches admin report form (ReportAmPmTime / DateTimePicker display). */
const REPORT_PDF_TIME_FORMAT = 'hh:mm A';
const REPORT_PDF_DATETIME_FORMAT = `${REPORT_PDF_DATE_FORMAT} ${REPORT_PDF_TIME_FORMAT}`;

function reportPdfAuOffset(at?: Date): string {
    const mins = sydneyOffsetMinutes(at || new Date());
    const sign = mins >= 0 ? '+' : '-';
    const abs = Math.abs(mins);
    const hh = String(Math.floor(abs / 60)).padStart(2, '0');
    const mm = String(abs % 60).padStart(2, '0');
    return `${sign}${hh}:${mm}`;
}

function reportPdfAuMoment(raw: unknown): moment.Moment {
    const via = momentSydney(raw as string | Date | null);
    if (via) return via;
    return moment().utcOffset(sydneyOffsetMinutes());
}

/** Parse stored report date+time as wall-clock (as entered), never shift by timezone. */
function parseReportPdfWallDateTime(val: unknown): moment.Moment | null {
    const s = String(val ?? '').trim();
    if (!s) return null;
    const wall = moment(
        s,
        [
            'YYYY-MM-DD HH:mm:ss',
            'YYYY-MM-DD HH:mm',
            'YYYY-MM-DDTHH:mm:ss',
            'YYYY-MM-DDTHH:mm',
            'YYYY MMM DD HH:mm:ss',
            'YYYY MMM DD HH:mm',
            'DD MMM YYYY HH:mm:ss',
            'DD MMM YYYY HH:mm',
            'YYYY MMM DD h:mm A',
            'YYYY MMM DD h:mm a',
            'DD MMM YYYY h:mm A',
            'DD MMM YYYY h:mm a',
            'YYYY-MM-DD h:mm A',
            'YYYY-MM-DD h:mm a',
            moment.ISO_8601,
        ],
        true,
    );
    if (wall.isValid()) return wall;
    const loose = moment(s);
    if (!loose.isValid()) return null;
    // Keep clock face as stored (form saves AU wall time as plain string).
    return loose.utcOffset(reportPdfAuOffset(), true);
}

function findReportDateInItems(reportItems: unknown): string | null {
    if (!Array.isArray(reportItems)) return null;
    for (const it of reportItems) {
        const t = String((it as any)?.type ?? '').toUpperCase();
        const v = String((it as any)?.value ?? '').trim();
        if (!v) continue;
        if (t === '[REPORT_DATE]') {
            const stored = parseReportWallClockDate(v);
            if (stored) return stored;
        }
        if (t === '[REPORT_DATETIME]' || t === 'DATETIME') {
            const stored = parseReportWallClockDate(v);
            if (stored) return stored;
        }
        if (t === 'DATE' || t === 'DATE_PICKER') {
            const stored = parseReportWallClockDate(v);
            if (stored) return stored;
        }
    }
    return null;
}

function findReportTimeInItems(reportItems: unknown): string | null {
    if (!Array.isArray(reportItems)) return null;
    for (const it of reportItems) {
        const t = String((it as any)?.type ?? '').toUpperCase();
        const v = String((it as any)?.value ?? '').trim();
        if (!v) continue;
        if (t === '[REPORT_TIME]' || t === 'TIME') {
            const parsed = parseReportWallClockTime(v);
            if (parsed) return parsed;
        }
        if (t === '[REPORT_DATETIME]' || t === 'DATETIME') {
            const m = moment(
                v,
                ['YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DD HH:mm', 'YYYY-MM-DDTHH:mm:ss', moment.ISO_8601],
                true,
            );
            if (m.isValid()) return m.format('HH:mm:ss');
            const loose = moment(v);
            if (loose.isValid()) return loose.format('HH:mm:ss');
        }
    }
    return null;
}

/** Both date and time from form fields — never invent midnight when only a date exists. */
function inferReportDateTimeFromItems(reportItems: unknown): moment.Moment | null {
    if (Array.isArray(reportItems)) {
        for (const it of reportItems) {
            const t = String((it as any)?.type ?? '').toUpperCase();
            const v = String((it as any)?.value ?? '').trim();
            if (!v) continue;
            if (t === '[REPORT_DATETIME]' || t === 'DATETIME') {
                const m = moment(
                    v,
                    ['YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DD HH:mm', 'YYYY-MM-DDTHH:mm:ss', moment.ISO_8601],
                    true,
                );
                if (m.isValid()) return m.utcOffset(reportPdfAuOffset(), true);
                const loose = moment(v);
                if (loose.isValid()) return loose.utcOffset(reportPdfAuOffset(), true);
            }
        }
    }
    const dateStr = findReportDateInItems(reportItems);
    const timeStr = findReportTimeInItems(reportItems);
    if (!timeStr) return null;
    const d = dateStr ?? moment().utcOffset(reportPdfAuOffset()).format('YYYY-MM-DD');
    const m = moment(`${d} ${timeStr}`, 'YYYY-MM-DD HH:mm:ss', true).utcOffset(reportPdfAuOffset(), true);
    return m.isValid() ? m : null;
}

function combineReportDateWithMoment(dateStr: string, ref: moment.Moment): moment.Moment {
    const t = ref.isValid() ? ref.format('HH:mm:ss') : '00:00:00';
    const m = moment(`${dateStr} ${t}`, 'YYYY-MM-DD HH:mm:ss', true).utcOffset(reportPdfAuOffset(), true);
    return m.isValid() ? m : ref;
}

/** Parse staff-selected wall-clock time stored as HH:mm:ss, HH:mm, or legacy date string. */
function parseReportWallClockTime(raw: unknown): string | null {
    const v = String(raw ?? '').trim();
    if (!v || v === 'Invalid date') return null;
    const strict = moment(v, ['HH:mm:ss', 'HH:mm', 'h:mm A', 'h:mm a'], true);
    if (strict.isValid()) return strict.format('HH:mm:ss');
    const loose = moment(v);
    if (loose.isValid() && !moment(v, 'YYYY-MM-DD', true).isValid()) {
        return loose.utcOffset(reportPdfAuOffset(), true).format('HH:mm:ss');
    }
    return null;
}

function parseReportWallClockDate(raw: unknown): string | null {
    const v = String(raw ?? '').trim();
    if (!v) return null;
    if (moment(v, 'YYYY-MM-DD', true).isValid()) return v;
    const m = moment(v);
    return m.isValid() ? m.utcOffset(reportPdfAuOffset(), true).format('YYYY-MM-DD') : null;
}

function formatReportPdfDateDisplay(raw: unknown): string {
    const stored = parseReportWallClockDate(raw);
    if (stored) {
        return moment(stored, 'YYYY-MM-DD', true)
            .utcOffset(reportPdfAuOffset(), true)
            .format(REPORT_PDF_DATE_FORMAT);
    }
    const s = String(raw ?? '').trim();
    if (!s) return '';
    const m = moment(s);
    return m.isValid() ? reportPdfAuMoment(m).format(REPORT_PDF_DATE_FORMAT) : s;
}

function formatReportPdfTimeDisplay(raw: unknown): string {
    const parsed = parseReportWallClockTime(raw);
    if (parsed) {
        const t = moment(parsed, ['HH:mm:ss', 'HH:mm'], true);
        if (t.isValid()) return t.format(REPORT_PDF_TIME_FORMAT);
    }
    const s = String(raw ?? '').trim();
    if (!s) return '';
    const m = moment(s, ['HH:mm:ss', 'HH:mm', 'h:mm A', 'h:mm a'], true);
    if (m.isValid()) return m.format(REPORT_PDF_TIME_FORMAT);
    const wall = parseReportPdfWallDateTime(s);
    if (wall) return wall.format(REPORT_PDF_TIME_FORMAT);
    return s;
}

/** Admin uploads embed epoch ms in filenames; use when check_in predates actual submit. */
function inferSubmissionMomentFromReportMedia(reports: unknown): moment.Moment | null {
    if (!Array.isArray(reports)) return null;
    let maxTs = 0;
    for (const r of reports) {
        const val = String(r?.value ?? '');
        const re = /\/(\d{13})(?:-|\.)/g;
        let match: RegExpExecArray | null;
        while ((match = re.exec(val)) !== null) {
            const ts = Number(match[1]);
            if (Number.isFinite(ts) && ts > maxTs) maxTs = ts;
        }
    }
    if (maxTs <= 0) return null;
    const m = moment(maxTs);
    return m.isValid() ? m : null;
}

function resolveReportPdfRowMoment(row: any, reportItems?: unknown): moment.Moment {
    const checkIn = row?.checkIn ?? row?.check_in;
    const createdAt = row?.createdAt ?? row?.created_at;
    const candidates = [createdAt, checkIn, row?.startTime, row?.start_time];
    let best: moment.Moment | null = null;
    for (const raw of candidates) {
        if (raw == null || raw === '') continue;
        const m = moment(raw);
        if (m.isValid()) {
            best = m;
            break;
        }
    }
    if (checkIn && createdAt) {
        const ci = moment(checkIn);
        const ca = moment(createdAt);
        if (ci.isValid() && ca.isValid()) {
            const forwardSkewMin = ci.diff(ca, 'minutes');
            if (forwardSkewMin >= 540 && forwardSkewMin <= 660) {
                best = ca;
            }
        }
    }
    const reportsForMedia = Array.isArray(reportItems) ? reportItems : row?.reports;
    const media = inferSubmissionMomentFromReportMedia(reportsForMedia);
    if (media && best) {
        const aheadMin = media.diff(best, 'minutes');
        const behindMin = best.diff(media, 'minutes');
        if (aheadMin > 30 || behindMin > 30) {
            best = media;
        }
    } else if (media && !best) {
        best = media;
    }
    if (!best || !moment(best).isValid()) {
        return reportPdfAuMoment(undefined);
    }
    const ci = checkIn != null && checkIn !== '' ? moment(checkIn) : null;
    const ca = createdAt != null && createdAt !== '' ? moment(createdAt) : null;
    const wallClockStorage =
        ci?.isValid() &&
        ca?.isValid() &&
        Math.abs(ci.diff(ca, 'minutes')) <= 2;
    if (wallClockStorage) {
        return moment(best).utcOffset(reportPdfAuOffset(), true);
    }
    return reportPdfAuMoment(best);
}

/** When the report was actually submitted — not PDF regen time or DB touch time. */
function getReportPdfReferenceMoment(row: any, reportItems?: unknown): moment.Moment {
    const fromItems = inferReportDateTimeFromItems(reportItems);
    if (fromItems) return fromItems;

    const rowMoment = resolveReportPdfRowMoment(row, reportItems);
    const itemDate = findReportDateInItems(reportItems);
    if (itemDate && rowMoment.isValid()) {
        return combineReportDateWithMoment(itemDate, rowMoment);
    }
    return rowMoment;
}

/** PDF footer: "2 Jun 2026 2:30 PM" (single separator before stamp is added by caller). */
function formatReportPdfSubmittedStamp(row: any, reportItems?: unknown): string {
    const m = getReportPdfReferenceMoment(row, reportItems);
    const stamp = m.format(REPORT_PDF_DATETIME_FORMAT);
    if (!stamp.endsWith(' 12:00 AM')) return stamp;
    const createdAt = row?.createdAt ?? row?.created_at;
    if (!createdAt) return stamp;
    const alt = reportPdfAuMoment(createdAt);
    if (!alt.isValid() || alt.format(REPORT_PDF_TIME_FORMAT) === '12:00 AM') return stamp;
    return alt.format(REPORT_PDF_DATETIME_FORMAT);
}

function formatReportPdfDateTimeValue(val: unknown): string {
    const s = String(val ?? '').trim();
    if (!s) return '';
    const wall = parseReportPdfWallDateTime(s);
    if (wall) return wall.format(REPORT_PDF_DATETIME_FORMAT);
    return s;
}

const puppeteer = require('puppeteer');
const AWS = require("aws-sdk");
const fs = require('fs');
const axios = require('axios')
function Chr4(): string {
    return Math.random().toString(16).slice(-4);
}

function makeOTP() {
    let text = "";
    const possible = "0123456789";

    for (let i = 0; i < 6; i++)
        text += possible.charAt(Math.floor(Math.random() * possible.length));

    return text;
}
async function uploadImageToS3(base64: string): Promise<string> {
    if (!base64 || typeof base64 !== 'string') return "";

    if (base64.startsWith('http://') || base64.startsWith('https://')) {
        return base64;
    }

    const AwsAccessKeyId = config.S3_ACCESS_KEY;
    const AwsSecretAccessKey = config.S3_SECRET_ACCCESS;
    const AWSBucket = config.S3_BUCKET;
    const SPACE_URL = config.S3_URL;
    const spacesEndpoint = new AWS.Endpoint(SPACE_URL);
    const s3 = new AWS.S3({
        endpoint: spacesEndpoint,
        accessKeyId: AwsAccessKeyId,
        secretAccessKey: AwsSecretAccessKey,
    });
    console.log('AwsAccessKeyId', {
        endpoint: spacesEndpoint,
        accessKeyId: AwsAccessKeyId,
        secretAccessKey: AwsSecretAccessKey,
    })
    // 👉 Extract MIME type
    const matches = base64.match(/^data:(.+);base64,(.+)$/);
    if (!matches || matches.length !== 3) {
        throw new Error("Invalid base64 string");
    }

    const mimeType = matches[1]; // e.g., image/png or application/pdf
    const base64Data = matches[2];

    const binaryData = Buffer.from(base64Data, "base64");

    // Determine file extension
    const extensionMap: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'application/pdf': 'pdf',
    };
    const extension = extensionMap[mimeType] || 'bin';

    const today = new Date();
    const dateStr = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
    const filename = `upload_${dateStr}_${Date.now()}_${Math.floor(Math.random() * 10000)}.${extension}`;

    // Upload to S3
    await s3.putObject({
        Bucket: AWSBucket,
        Key: filename,
        Body: binaryData,
        // ACL: "public-read",
        ContentEncoding: 'base64',
        ContentType: mimeType,
    }).promise(); // sử dụng .promise() để await dễ hơn

    return `https://${AWSBucket}.${SPACE_URL}/${filename}`;
}

export const generatePresignedUrl = async (filename: string, mimeType: string) => {
    const fileKey = `uploads/${Date.now()}_${filename}`;

    const AwsAccessKeyId = config.S3_ACCESS_KEY;
    const AwsSecretAccessKey = config.S3_SECRET_ACCCESS;
    const AWSBucket = config.S3_BUCKET;
    const SPACE_URL = config.S3_URL;
    const spacesEndpoint = new AWS.Endpoint(SPACE_URL);
    const s3 = new AWS.S3({
        endpoint: spacesEndpoint,
        accessKeyId: AwsAccessKeyId,
        secretAccessKey: AwsSecretAccessKey,
    });
    const params = {
        Bucket: AWSBucket,
        Key: fileKey,
        Expires: 60, // 60s
        ContentType: mimeType,
        ACL: 'public-read' // hoặc bỏ nếu bucket không cho ACL
    };

    const uploadUrl = await s3.getSignedUrlPromise('putObject', params);

    return {
        uploadUrl,
        fileUrl: `https://${AWSBucket}.${SPACE_URL}/${fileKey}`
    };
};

function customHttpCode(res, result: IErrorData) {
    if (result.code !== errorCode.SUCCESS.code) {
        return res.status(HttpStatus.BAD_REQUEST).send(result);
    }
    // else if (!result.data) {
    //     return res.status(HttpStatus.NO_CONTENT).send(result);
    // }
    return res.status(HttpStatus.OK).send(result);
}

function IsEmptyOrUndefined(str) {
    return (!str || str.length === 0);
}

function Chr6(): string {
    return Math.random().toString(16).slice(-6);
}

async function synUserInfoToRedisV2(user: User, userRepository: Repository<User>, redis: any) {
    try {
        user.password = undefined;
        await redis.hset(redisKey.USERS, user.id, JSON.stringify(user));
    } catch (error) {
        console.log("error", error);
        this.logger.error(error);
        return errorCode.EXCEPTION;
    }
}

const editFileName = (
    req: Request,
    file: any,
    callback
) => {
    const name = file.originalname.split('.')[0].replace(/ +/g, '_');
    const fileExtName = path.extname(file.originalname);
    const randomName = Array(4)
        .fill(null)
        .map(() => Math.round(Math.random() * 16).toString(16))
        .join('');
    callback(null, `${name}-${randomName}${fileExtName}`);
};

const imageFileFilter = (
    req: Request,
    file: any,
    callback
) => {
    const name = String(file?.originalname || '').toLowerCase();
    // Block path traversal / weird names
    if (name.includes('..') || name.includes('/') || name.includes('\\')) {
        return callback(new Error('Invalid file name'), false);
    }
    const mime = String(file?.mimetype || '').toLowerCase();
    // SEC-M2: strict allow-list (no dll/evtx/dat/exe/etc.)
    const extOk = !!name.match(
        /\.(webp|jpg|jpeg|png|gif|avif|heic|heif|doc|docx|pdf|xls|xlsx|mp4|mov|m4v|webm|avi|3gp|mpeg|mpg)$/,
    );
    // Some Android/iOS camera uploads omit an extension; allow by MIME type.
    const mimeOk =
        mime.startsWith('image/') ||
        mime.startsWith('video/') ||
        mime === 'application/pdf' ||
        mime === 'application/msword' ||
        mime ===
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        mime === 'application/vnd.ms-excel' ||
        mime ===
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (!extOk && !mimeOk) {
        return callback(new Error('Only image/video/document files are allowed!'), false);
    }
    callback(null, true);
};

export const fileFilter = (
    req: Request,
    file: any,
    callback
) => {
    if (!file.originalname.toLowerCase().match(/\.(xlsx|xls)$/)) {
        return callback(new Error('Only image files are allowed!'), false);
    }
    callback(null, true);
};


function removeAccents(str) {
    return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function convertToSlug(slug: string) {
    slug = slug.replace(/^\s+|\s+$/g, "");
    slug = slug.toLowerCase();
    slug = slug.replace(/á|à|ả|ạ|ã|ă|ắ|ằ|ẳ|ẵ|ặ|â|ấ|ầ|ẩ|ẫ|ậ/gi, 'a');
    slug = slug.replace(/é|è|ẻ|ẽ|ẹ|ê|ế|ề|ể|ễ|ệ/gi, 'e');
    slug = slug.replace(/i|í|ì|ỉ|ĩ|ị/gi, 'i');
    slug = slug.replace(/ó|ò|ỏ|õ|ọ|ô|ố|ồ|ổ|ỗ|ộ|ơ|ớ|ờ|ở|ỡ|ợ/gi, 'o');
    slug = slug.replace(/ú|ù|ủ|ũ|ụ|ư|ứ|ừ|ử|ữ|ự/gi, 'u');
    slug = slug.replace(/ý|ỳ|ỷ|ỹ|ỵ/gi, 'y');
    slug = slug.replace(/đ/gi, 'd');
    /* eslint-disable */
    slug = slug.replace(/\`|\~|\!|\@|\#|\||\$|\%|\^|\&|\*|\(|\)|\+|\=|\,|\.|\/|\?|\>|\<|\'|\"|\:|\;|_/gi, '');

    slug = slug.replace(/ /gi, "-");

    slug = slug.replace(/\-\-\-\-\-/gi, '-');
    slug = slug.replace(/\-\-\-\-/gi, '-');
    slug = slug.replace(/\-\-\-/gi, '-');
    slug = slug.replace(/\-\-/gi, '-');
    slug = '@' + slug + '@';
    slug = slug.replace(/\@\-|\-\@|\@/gi, '');
    return slug;
}

function convertNumber(number) {
    if (!isNaN(number)) {
        // return parseFloat(number).toFixed(2).replace(/./g, function (c, i, a) {
        //     return i && c !== "," && (a.length - i) % 3 === 0 ? "," + c : c;
        // });
        return "" + parseFloat(number).toFixed(0).replace(/(\d)(?=(\d{3})+(?!\d))/g, "$1,")
    } else {
        return 0;
    }
}

// null 값 처리
function fGetParm(val) {
    if (val == null) val = '';
    return val;
}

function sleep(ms) {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
/** Load image bytes from URL, data URI, or local path under project `public/`. */
async function loadImageBufferForPdf(src: string): Promise<Buffer> {
    const s = String(src || '').trim();
    if (!s) throw new Error('empty image src');

    const dataMatch = s.match(/^data:image\/[^;]+;base64,(.+)$/i);
    if (dataMatch) {
        return Buffer.from(dataMatch[1], 'base64');
    }

    if (/^https?:\/\//i.test(s)) {
        const response = await axios.get(s, {
            responseType: 'arraybuffer',
            timeout: 45_000,
            maxContentLength: 25 * 1024 * 1024,
            validateStatus: (st) => st >= 200 && st < 400,
        });
        return Buffer.from(response.data);
    }

    const cwd = process.cwd();
    const publicRoot = getPublicRoot();
    const rel = s.replace(/^\/+/, '');
    const candidates: string[] = [];
    if (/^public[/\\]/i.test(rel)) candidates.push(path.join(cwd, rel));
    candidates.push(path.join(publicRoot, rel.replace(/^public[/\\]/i, '')));
    candidates.push(path.join(cwd, rel));
    const pubPart = s.split(/public[/\\]/i)[1];
    if (pubPart) {
        candidates.push(path.join(cwd, 'public', pubPart.replace(/^[/\\]+/, '')));
        candidates.push(path.join(publicRoot, pubPart.replace(/^[/\\]+/, '')));
    }
    const base = String(config.BASE_UPLOAD_URL || '').replace(/\/+$/, '');
    if (base && s.startsWith(base)) {
        const trimmed = s.slice(base.length).replace(/^\/+/, '');
        candidates.push(path.join(cwd, trimmed));
        candidates.push(path.join(cwd, 'public', trimmed.replace(/^public[/\\]/i, '')));
        candidates.push(path.join(publicRoot, trimmed.replace(/^public[/\\]/i, '')));
    }

    for (const p of candidates) {
        try {
            if (p && fs.existsSync(p)) return await fs.promises.readFile(p);
        } catch {
            /* try next */
        }
    }
    throw new Error(`Image not found: ${s.slice(0, 160)}`);
}

async function imageBufferToJpegDataUri(buf: Buffer): Promise<string> {
    const metadata = await sharp(buf).metadata();
    const w = metadata.width || 0;
    const h = metadata.height || 0;
    const shouldCompress = w > 1000 || h > 1000;
    const shouldCompress2 = w > 500 || h > 500;
    const out = await sharp(buf)
        .jpeg({
            quality: shouldCompress ? 30 : shouldCompress2 ? 50 : 85,
            mozjpeg: true,
        })
        .toBuffer();
    return `data:image/jpeg;base64,${out.toString('base64')}`;
}

function normalizeUnicodeForPdf(text: unknown): string {
    let s = String(text ?? '');
    // Mojibake: en-dash UTF-8 shown as "â€" + char in PDF
    s = s.replace(/\u00e2\u20ac./g, '-');
    s = s.replace(/â€./g, '-');
    s = s.replace(/\u2013/g, '-');
    s = s.replace(/\u2014/g, '-');
    s = s.replace(/\u2212/g, '-');
    s = s.replace(/[\u2018\u2019]/g, "'");
    s = s.replace(/[\u201C\u201D]/g, '"');
    s = s.replace(/\u2026/g, '...');
    // Drop any remaining non-ASCII so Chromium/pdf-lib never mangle labels
    s = s.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '');
    return s;
}

function escapeHtml(unsafe: unknown): string {
    if (unsafe == null) return '';
    return normalizeUnicodeForPdf(unsafe)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function escapeAttr(unsafe: string): string {
    return String(unsafe ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;');
}

function joinPublicUrl(base: string, relativePath: string): string {
    let b = String(base || '').replace(/\/+$/, '');
    // Never publish localhost PDF/file links — use APP_URL / internal upload host instead.
    try {
        if (b) {
            const host = new URL(b).hostname.toLowerCase();
            if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
                b = '';
            }
        }
    } catch {
        /* keep b */
    }
    if (!b) {
        const app = String(config.APP_URL || '').replace(/\/+$/, '');
        if (app) b = app;
    }
    const p = String(relativePath || '').replace(/^\/+/g, '');
    if (!b) return p.startsWith('/') ? p : `/${p}`;
    return `${b}/${p}`;
}

function stripHtmlTags(s: unknown): string {
    return String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeReportFieldType(t: unknown): string {
    const u = String(t ?? '').trim().toUpperCase().replace(/\s+/g, '_');
    if (u === 'RESIZEALE_TEXTBOX' || u === 'RESIZABLE_TEXTBOX') return 'TEXTAREA';
    if (u === 'PHOTO' || u === 'PHOTOS' || u === 'IMAGE') return 'IMAGES';
    return u;
}

function parseReportMediaList(v: unknown): string[] {
    if (v == null || v === '') return [];
    if (Array.isArray(v)) return v.map(String).map((x) => x.trim()).filter(Boolean);
    const s = String(v).trim();
    if (!s || s === '[]') return [];
    try {
        const p = JSON.parse(s);
        if (Array.isArray(p)) return p.map(String).map((x) => x.trim()).filter(Boolean);
        if (p && typeof p === 'object') {
            const before = Array.isArray((p as any).before)
                ? (p as any).before.map(String).map((x: string) => x.trim()).filter(Boolean)
                : [];
            const after = Array.isArray((p as any).after)
                ? (p as any).after.map(String).map((x: string) => x.trim()).filter(Boolean)
                : [];
            if (before.length || after.length || 'before' in (p as object) || 'after' in (p as object)) {
                return [...before, ...after];
            }
        }
        if (typeof p === 'string' && p.trim()) return [p.trim()];
    } catch {
        if (/^https?:\/\//i.test(s) || s.startsWith('/') || /^data:image\//i.test(s)) return [s];
        return s.split(/[,|;\n\r]+/).map((x) => x.trim()).filter(Boolean);
    }
    return [];
}

function parseBeforeAfterReportMedia(v: unknown): { before: string[]; after: string[] } | null {
    if (v == null || v === '') return null;
    try {
        const p = typeof v === 'string' ? JSON.parse(v) : v;
        if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
        if (!('before' in p) && !('after' in p)) return null;
        return {
            before: Array.isArray((p as any).before)
                ? (p as any).before.map(String).map((x: string) => x.trim()).filter(Boolean)
                : [],
            after: Array.isArray((p as any).after)
                ? (p as any).after.map(String).map((x: string) => x.trim()).filter(Boolean)
                : [],
        };
    } catch {
        return null;
    }
}

function resolveReportPdfTemplatePath(): string {
    const envPath = process.env.REPORT_PDF_TEMPLATE_PATH?.trim();
    if (envPath && fs.existsSync(envPath)) return path.normalize(envPath);

    const cwd = process.cwd();
    const candidates = [
        path.join(cwd, 'template.html'),
        path.join(__dirname, '..', '..', 'template.html'),
        path.join(__dirname, '..', '..', '..', 'template.html'),
    ];
    for (const p of candidates) {
        if (fs.existsSync(p)) return path.normalize(p);
    }
    throw new Error(
        `Report PDF template not found. Set REPORT_PDF_TEMPLATE_PATH or add template.html (tried: ${candidates.join(', ')})`,
    );
}

/** Embed logo in PDF HTML so Puppeteer does not need external HTTP (avoids broken images). */
async function resolveReportPdfLogoDataUri(): Promise<string> {
    const envPath = process.env.REPORT_PDF_LOGO_PATH?.trim();
    if (envPath) {
        try {
            const buf = await fs.promises.readFile(envPath);
            return await imageBufferToDataUriForPdf(buf);
        } catch (e) {
            console.warn('[report-pdf] REPORT_PDF_LOGO_PATH read failed', e);
        }
    }

    const envUrl = process.env.REPORT_PDF_LOGO_URL?.trim();
    if (envUrl) {
        try {
            const buf = await loadImageBufferForPdf(envUrl);
            return await imageBufferToDataUriForPdf(buf);
        } catch (e) {
            console.warn('[report-pdf] REPORT_PDF_LOGO_URL fetch failed', e);
        }
    }

    const publicRoot = getPublicRoot();
    const logoCandidates = [
        path.join(publicRoot, 'assets', 'servicelink-logo.png'),
        path.join(process.cwd(), 'public', 'assets', 'servicelink-logo.png'),
        path.join(publicRoot, 'upload', 'files', 'logo-a8a4.png'),
    ];
    for (const p of logoCandidates) {
        try {
            if (p && fs.existsSync(p)) {
                const buf = await fs.promises.readFile(p);
                return await imageBufferToDataUriForPdf(buf);
            }
        } catch {
            /* try next */
        }
    }

    console.warn('[report-pdf] No logo file found; PDF header logo will be omitted.');
    return '';
}

async function imageBufferToDataUriForPdf(buf: Buffer): Promise<string> {
    const metadata = await sharp(buf).metadata();
    const format = String(metadata.format || 'png').toLowerCase();
    if (format === 'jpeg' || format === 'jpg') {
        return `data:image/jpeg;base64,${buf.toString('base64')}`;
    }
    if (format === 'png') {
        return `data:image/png;base64,${buf.toString('base64')}`;
    }
    const out = await sharp(buf).png().toBuffer();
    return `data:image/png;base64,${out.toString('base64')}`;
}

function formatTableForPdf(val: unknown): string {
    try {
        const parsed = typeof val === 'string' ? JSON.parse(val) : val;
        if (!Array.isArray(parsed) || parsed.length === 0) return escapeHtml(String(val ?? ''));

        if (typeof parsed[0] !== 'object' || parsed[0] === null) {
            let html =
                '<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px;"><tbody>';
            for (const cell of parsed) {
                html += `<tr><td>${escapeHtml(String(cell ?? ''))}</td></tr>`;
            }
            html += '</tbody></table>';
            return html;
        }

        const keys = Object.keys(parsed[0] as object);
        let html =
            '<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px;"><thead><tr>';
        for (const k of keys) html += `<th>${escapeHtml(k)}</th>`;
        html += '</tr></thead><tbody>';

        for (const row of parsed) {
            html += '<tr>';
            for (const k of keys) {
                html += `<td>${escapeHtml(String((row as Record<string, unknown>)[k] ?? ''))}</td>`;
            }
            html += '</tr>';
        }
        html += '</tbody></table>';
        return html;
    } catch {
        return escapeHtml(String(val ?? ''));
    }
}

function formatJsonPretty(val: unknown): string {
    try {
        const p = typeof val === 'string' ? JSON.parse(val) : val;
        return escapeHtml(JSON.stringify(p, null, 2));
    } catch {
        return escapeHtml(String(val ?? ''));
    }
}

function getReportSeverityLevel(items: any[]): 'low' | 'medium' | 'high' | 'critical' | '' {
    if (!Array.isArray(items)) return '';
    const severityItem = items.find((it) =>
        String(it?.name || '')
            .trim()
            .toLowerCase()
            .includes('severity'),
    );
    const raw = String(severityItem?.value ?? '')
        .trim()
        .toLowerCase();
    if (raw === 'low') return 'low';
    if (raw === 'medium') return 'medium';
    if (raw === 'high') return 'high';
    if (raw === 'critical') return 'critical';
    return '';
}

function getTitleBarClassForSeverity(level: string): string {
    if (level === 'low') return 'title-bar title-bar--severity-low';
    if (level === 'medium') return 'title-bar title-bar--severity-medium';
    if (level === 'high') return 'title-bar title-bar--severity-high';
    if (level === 'critical') return 'title-bar title-bar--severity-critical';
    return 'title-bar';
}

function isSafetyAuditPdf(row: any, items: any[]): boolean {
    const cat = String(row?.reportTemplate?.category || '')
        .trim()
        .toUpperCase();
    if (cat === 'SAFETY_AUDIT') return true;
    const name = String(row?.reportTemplate?.name || row?.taskName || '')
        .trim()
        .toLowerCase();
    if (name.includes('safety audit') || name.includes('environmental audit')) return true;
    const list = Array.isArray(items) ? items : [];
    const yesNoCount = list.filter((it) => normalizeReportFieldType(it?.type) === 'YES_NO').length;
    if (yesNoCount >= 8 && yesNoCount > list.length * 0.4) return true;
    return countComplianceResultValues(list).total >= 8;
}

function countYesNoValues(items: any[]): { yes: number; no: number; blank: number; total: number } {
    let yes = 0;
    let no = 0;
    let blank = 0;
    for (const it of items || []) {
        if (normalizeReportFieldType(it?.type) !== 'YES_NO') continue;
        const yn = String(it?.value ?? '')
            .trim()
            .toUpperCase();
        if (yn === 'YES' || yn === 'TRUE' || yn === '1') yes += 1;
        else if (yn === 'NO' || yn === 'FALSE' || yn === '0') no += 1;
        else blank += 1;
    }
    return { yes, no, blank, total: yes + no + blank };
}

function getTitleBarClassForAudit(counts: { yes: number; no: number; total: number }): string {
    if (counts.total <= 0) return 'title-bar';
    if (counts.no === 0 && counts.yes > 0) return 'title-bar title-bar--severity-low';
    if (counts.no >= 5 || counts.no / counts.total >= 0.3) {
        return 'title-bar title-bar--severity-high';
    }
    if (counts.no > 0) return 'title-bar title-bar--severity-medium';
    return 'title-bar';
}

function getTitleBarClassForCompliance(counts: { c: number; nc: number; na: number; total: number }): string {
    if (counts.total <= 0) return 'title-bar';
    if (counts.nc === 0 && counts.c > 0) return 'title-bar title-bar--severity-low';
    if (counts.nc >= 5 || counts.nc / counts.total >= 0.3) {
        return 'title-bar title-bar--severity-high';
    }
    if (counts.nc > 0) return 'title-bar title-bar--severity-medium';
    return 'title-bar';
}

function findOverallAssessmentLabel(items: any[]): string {
    for (const it of items || []) {
        const name = String(it?.name || '').trim().toLowerCase();
        if (!name.includes('overall assessment')) continue;
        const value = String(it?.value ?? '').trim();
        if (value) return value;
    }
    return '';
}

function buildComplianceScorecardHtml(
    counts: { c: number; nc: number; na: number; total: number },
    overall: string,
): string {
    if (counts.total <= 0) return '';
    const rate = Math.round((counts.c / counts.total) * 100);
    const overallLower = overall.toLowerCase();
    let overallClass = 'score-overall';
    if (overallLower.includes('satisfactory')) overallClass += ' score-overall--ok';
    else if (overallLower.includes('critical')) overallClass += ' score-overall--critical';
    else if (overallLower.includes('action')) overallClass += ' score-overall--action';
    return `
      <div class="audit-scorecard-wrap">
        <div class="audit-legend">
          <span class="legend-item"><span class="pill pill-compliant">C</span> Compliant</span>
          <span class="legend-item"><span class="pill pill-noncompliant">NC</span> Non-compliant</span>
          <span class="legend-item"><span class="pill pill-na">NA</span> Not applicable</span>
        </div>
        <div class="audit-scorecard">
          <div class="score-card score-c">
            <div class="score-num">${counts.c}</div>
            <div class="score-label">C · Compliant</div>
          </div>
          <div class="score-card score-nc">
            <div class="score-num">${counts.nc}</div>
            <div class="score-label">NC · Non-compliant</div>
          </div>
          <div class="score-card score-na">
            <div class="score-num">${counts.na}</div>
            <div class="score-label">NA · Not applicable</div>
          </div>
          <div class="score-card score-rate">
            <div class="score-num">${rate}%</div>
            <div class="score-label">Compliance rate</div>
          </div>
          <div class="score-card ${overallClass}">
            <div class="score-status">${escapeHtml(overall || 'Pending')}</div>
            <div class="score-label">Overall assessment</div>
          </div>
        </div>
      </div>`;
}

function fieldRow(encName: string, innerHtml: string, opts?: { stack?: boolean }): string {
    const rowClass = opts?.stack ? 'field-row field-row--stack' : 'field-row';
    return `
            <div class="${rowClass}">
                <div class="field-label">${encName}</div>
                <div class="field-value">${innerHtml}</div>
            </div>`;
}

function getReportFieldSection(it: any, row: any): string {
    const direct = it?.config?.section ?? it?.section;
    if (direct != null && String(direct).trim()) return String(direct).trim();
    const tplItems = row?.reportTemplate?.items;
    if (!Array.isArray(tplItems)) return '';
    const match = tplItems.find(
        (t: any) => String(t?.name || '').trim() === String(it?.name || '').trim(),
    );
    const fromTpl = match?.config?.section;
    return fromTpl != null ? String(fromTpl).trim() : '';
}

function selectValuePill(fieldName: string, val: unknown): string {
    const text = String(val ?? '').trim();
    if (!text) return `<span class="value-text muted">—</span>`;
    const lower = text.toLowerCase();
    const nameLower = String(fieldName || '').toLowerCase();
    const compliance = classifyComplianceResult(text);
    if (compliance === 'C') {
        return `<span class="pill pill-compliant" title="Compliant">C</span>`;
    }
    if (compliance === 'NC') {
        return `<span class="pill pill-noncompliant" title="Non-compliant">NC</span>`;
    }
    if (compliance === 'NA') {
        return `<span class="pill pill-na" title="Not applicable">NA</span>`;
    }
    if (nameLower.includes('overall assessment')) {
        if (lower.includes('satisfactory')) {
            return `<span class="pill pill-severity-low">${escapeHtml(text)}</span>`;
        }
        if (lower.includes('critical')) {
            return `<span class="pill pill-severity-critical">${escapeHtml(text)}</span>`;
        }
        if (lower.includes('action')) {
            return `<span class="pill pill-severity-medium">${escapeHtml(text)}</span>`;
        }
    }
    if (nameLower.includes('severity') || nameLower === 'risk' || nameLower.endsWith(' risk')) {
        if (lower === 'low') return `<span class="pill pill-severity-low">${escapeHtml(text)}</span>`;
        if (lower === 'medium') return `<span class="pill pill-severity-medium">${escapeHtml(text)}</span>`;
        if (lower === 'high' || lower === 'critical') {
            return `<span class="pill pill-severity-high">${escapeHtml(text)}</span>`;
        }
    }
    if (nameLower.includes('status')) {
        if (lower === 'open') return `<span class="pill pill-severity-medium">${escapeHtml(text)}</span>`;
        if (lower.includes('progress')) return `<span class="pill pill-select">${escapeHtml(text)}</span>`;
        if (lower === 'closed') return `<span class="pill pill-severity-low">${escapeHtml(text)}</span>`;
        if (lower.includes('escalat')) return `<span class="pill pill-severity-high">${escapeHtml(text)}</span>`;
    }
    if (nameLower.includes('incident type') || nameLower.includes('type')) {
        return `<span class="pill pill-select">${escapeHtml(text)}</span>`;
    }
    return `<span class="value-text">${escapeHtml(text)}</span>`;
}

function formatChecklistForPdf(val: unknown): string {
    try {
        const p = typeof val === 'string' ? JSON.parse(val) : val;
        if (Array.isArray(p)) return escapeHtml(p.map(String).join(', '));
        if (p && typeof p === 'object') return escapeHtml(JSON.stringify(p));
    } catch {
        /* fallthrough */
    }
    return escapeHtml(String(val ?? ''));
}

function pickTrimmed(...vals: unknown[]): string {
    for (const v of vals) {
        const s = String(v ?? '').trim();
        if (s) return s;
    }
    return '';
}

function normalizePdfTaskSiteFields(row: any): void {
    if (!row || typeof row !== 'object') return;
    if (!row.siteName) row.siteName = row.site_name || '';
    if (!row.siteAddress) row.siteAddress = row.site_address || '';
    if (row.siteId == null && row.site_id != null) row.siteId = row.site_id;
}

function resolvePdfSiteName(row: any, it?: any): string {
    return pickTrimmed(
        it?.value,
        row?.siteName,
        row?.site_name,
        row?.site?.name,
        row?.jobSite?.name,
    );
}

function resolvePdfSiteAddress(row: any, it?: any): string {
    return pickTrimmed(
        it?.value,
        row?.siteAddress,
        row?.site_address,
        row?.site?.addressName,
        row?.site?.address_name,
        row?.jobSite?.addressName,
    );
}

function isPdfSiteNameItem(it: any): boolean {
    const t = String(it?.type || '').toUpperCase();
    const n = String(it?.name || '').trim().toLowerCase();
    return t === '[SITE_NAME]' || n === 'site name' || n === 'site name:';
}

function isPdfSiteAddressItem(it: any): boolean {
    const t = String(it?.type || '').toUpperCase();
    const n = String(it?.name || '').trim().toLowerCase().replace(/:$/, '');
    return t === '[SITE_ADDRESS]' || n === 'site address';
}

function isPdfDescriptionItem(it: any): boolean {
    const n = String(it?.name || '').trim().toLowerCase().replace(/:$/, '');
    return n === 'description' || n === 'task description';
}

/** Ensure Site Name / Site Address (and task Description) appear near the top of every report PDF. */
function ensurePdfSiteReportItems(row: any, items: any[]): any[] {
    const list = Array.isArray(items) ? [...items] : [];
    const templateItems = Array.isArray(row?.reportTemplate?.items)
        ? row.reportTemplate.items
        : [];

    const hasName = list.some(isPdfSiteNameItem);
    const hasAddress = list.some(isPdfSiteAddressItem);
    const hasDescription = list.some(isPdfDescriptionItem);

    const templateName = templateItems.find(isPdfSiteNameItem);
    const templateAddress = templateItems.find(isPdfSiteAddressItem);

    const siteName = resolvePdfSiteName(row, list.find(isPdfSiteNameItem) || templateName);
    const siteAddress = resolvePdfSiteAddress(
        row,
        list.find(isPdfSiteAddressItem) || templateAddress,
    );
    const description = String(row?.description || '').trim();

    const inject: any[] = [];
    if (!hasName) {
        inject.push({
            name: templateName?.name || 'Site Name',
            type: '[SITE_NAME]',
            value: siteName,
            order: -20,
        });
    } else {
        for (const it of list) {
            if (isPdfSiteNameItem(it) && !String(it.value || '').trim()) {
                it.value = siteName;
            }
        }
    }
    if (!hasAddress) {
        inject.push({
            name: templateAddress?.name || 'Site Address',
            type: '[SITE_ADDRESS]',
            value: siteAddress,
            order: -19,
        });
    } else {
        for (const it of list) {
            if (isPdfSiteAddressItem(it) && !String(it.value || '').trim()) {
                it.value = siteAddress;
            }
        }
    }
    if (!hasDescription && description) {
        inject.push({
            name: 'Description',
            type: 'TEXTAREA',
            value: description,
            order: -18,
        });
    }

    if (!inject.length) return list;
    return [...inject, ...list].sort(
        (a, b) => (+a?.order || 0) - (+b?.order || 0) || (+a?.id || 0) - (+b?.id || 0),
    );
}

async function buildImagesGalleryHtml(urls: string[]): Promise<{ parts: string[]; html: string }> {
    const parts: string[] = [];
    for (const src of urls) {
        try {
            const buf = await loadImageBufferForPdf(src);
            const uri = await imageBufferToJpegDataUri(buf);
            parts.push(`<div class="images-item"><img alt="" src="${escapeAttr(uri)}" /></div>`);
        } catch (e: any) {
            console.warn('PDF: skip image', String(src).slice(0, 200), e?.message || e);
            parts.push(
                `<div class="images-item" style="font-size:12px;color:#888;">${escapeHtml(
                    `[Image unavailable] ${String(src).slice(0, 80)}`,
                )}</div>`,
            );
        }
    }
    return {
        parts,
        html: parts.length ? `<div class="images">${parts.join('')}</div>` : '',
    };
}

/** Normalize stored before/after photo field titles for PDF (Before Photos first). */
function normalizeBeforeAfterPhotoLabel(fieldName: string): string {
    const n = String(fieldName || '')
        .trim()
        .toLowerCase()
        .replace(/[\u2013\u2014\u2212]/g, '-')
        .replace(/\s+/g, ' ');
    if (/(^|[-\s])before(\s+photos?)?$/.test(n) || n.endsWith('- before') || n.endsWith('— before')) {
        return 'Before Photos';
    }
    if (/(^|[-\s])after(\s+photos?)?$/.test(n) || n.endsWith('- after') || n.endsWith('— after')) {
        return 'After Photos';
    }
    if (/before\s*(and|&|\+)\s*after/.test(n)) {
        return 'Before and After Photos';
    }
    return String(fieldName || '').trim() || 'Photos';
}

async function buildImagesBlock(fieldName: string, value: unknown): Promise<string> {
    const split = parseBeforeAfterReportMedia(value);
    if (split) {
        // Always Before Photos first, then After Photos — never "… - After" under the parent title.
        const before = await buildImagesGalleryHtml(split.before);
        const after = await buildImagesGalleryHtml(split.after);
        return `
          <div class="field-row">
            <div class="field-label">Before Photos</div>
            <div class="field-value"><span class="value-text muted">${before.parts.length ? '' : 'No images'}</span></div>
          </div>
          ${before.html}
          <div class="field-row">
            <div class="field-label">After Photos</div>
            <div class="field-value"><span class="value-text muted">${after.parts.length ? '' : 'No images'}</span></div>
          </div>
          ${after.html}`;
    }
    const urls = parseReportMediaList(value);
    const gallery = await buildImagesGalleryHtml(urls);
    const label = normalizeBeforeAfterPhotoLabel(fieldName);
    return `
          <div class="field-row">
            <div class="field-label">${escapeHtml(label)}</div>
            <div class="field-value"><span class="value-text muted">${gallery.parts.length ? '' : 'No images'}</span></div>
          </div>
          ${gallery.html}`;
}

async function renderReportField(
    row: any,
    it: any,
    opts: { hasNoteHeader: boolean; reportItems?: unknown; auditLayout?: boolean },
): Promise<string> {
    const rawType = it?.type;
    const type = normalizeReportFieldType(rawType);
    const name = String(it?.name ?? '');
    const encName = escapeHtml(name);
    const val = it?.value;
    const stackLong =
        !!opts.auditLayout && (name.length > 52 || type === 'TEXTAREA' || type === 'TEXT_AREA');

    if (opts.hasNoteHeader && name === 'Note') return '';

    if (type === 'YES_NO') {
        const yn = String(val ?? '')
            .trim()
            .toUpperCase();
        if (!yn) {
            return fieldRow(encName, `<span class="value-text muted">—</span>`, {
                stack: stackLong || (!!opts.auditLayout && name.length > 40),
            });
        }
        const isYes = yn === 'YES' || yn === 'TRUE' || yn === '1';
        const isNo = yn === 'NO' || yn === 'FALSE' || yn === '0';
        const label = yn === 'YES' || yn === 'NO' ? yn : String(val ?? '');
        const pillClass = isYes ? 'pill-yes' : isNo ? 'pill-no' : 'pill-select';
        return fieldRow(
            encName,
            `<span class="pill ${pillClass}">${escapeHtml(label || '—')}</span>`,
            { stack: stackLong || (!!opts.auditLayout && name.length > 40) },
        );
    }

    if (rawType === '[SITE_NAME]' || type === '[SITE_NAME]') {
        const siteName = resolvePdfSiteName(row, it);
        return fieldRow(
            encName || 'Site Name',
            `<span>${escapeHtml(siteName || '—')}</span>`,
        );
    }

    if (rawType === '[SITE_ADDRESS]' || type === '[SITE_ADDRESS]') {
        const siteAddress = resolvePdfSiteAddress(row, it);
        return fieldRow(
            encName || 'Site Address',
            `<span>${escapeHtml(siteAddress || '—')}</span>`,
        );
    }

    if (rawType === '[REPORT_BY]' || type === '[REPORT_BY]') {
        return fieldRow(encName, `<span>${escapeHtml(getReportPdfSubmittedByLabel(row))}</span>`);
    }

    if ((rawType === '[CUSTOMER_NAME]' || type === '[CUSTOMER_NAME]') && row?.customer?.customerInfo?.companyName) {
        return fieldRow(encName, `<span>${escapeHtml(row.customer.customerInfo.companyName)}</span>`);
    }

    if (rawType === '[REPORT_DATE]' || type === '[REPORT_DATE]') {
        const valStr = String(val ?? '').trim();
        const display = formatReportPdfDateDisplay(valStr)
            || getReportPdfReferenceMoment(row, opts.reportItems).format(REPORT_PDF_DATE_FORMAT);
        return fieldRow(encName, `<span>${escapeHtml(display)}</span>`);
    }

    if (rawType === '[REPORT_TIME]' || type === '[REPORT_TIME]') {
        const valStr = String(val ?? '').trim();
        const storedTime = parseReportWallClockTime(valStr) ?? findReportTimeInItems(opts.reportItems);
        const display = storedTime
            ? formatReportPdfTimeDisplay(storedTime)
            : getReportPdfReferenceMoment(row, opts.reportItems).format(REPORT_PDF_TIME_FORMAT);
        return fieldRow(encName, `<span>${escapeHtml(display)}</span>`);
    }

    if (rawType === '[REPORT_DATETIME]' || type === '[REPORT_DATETIME]') {
        const valStr = String(val ?? '').trim();
        const display = valStr
            ? formatReportPdfDateTimeValue(valStr)
            : getReportPdfReferenceMoment(row, opts.reportItems).format(REPORT_PDF_DATETIME_FORMAT);
        return fieldRow(encName, `<span>${escapeHtml(display)}</span>`);
    }

    if (type === 'TEXT' && name !== 'Note' && val) {
        return fieldRow(encName, `<span>${escapeHtml(val)}</span>`);
    }

    if ((type === 'TEXTAREA' || type === 'TEXT_AREA') && val) {
        return fieldRow(encName, `<span class="value-text">${escapeHtml(val)}</span>`, {
            stack: stackLong,
        });
    }

    if (type === 'RICH_TEXT' && val) {
        const plain = stripHtmlTags(val);
        return fieldRow(encName, `<span style="white-space:pre-wrap;">${escapeHtml(plain)}</span>`);
    }

    if ((type === 'DATE' || type === 'DATE_PICKER') && val) {
        return fieldRow(encName, `<span>${escapeHtml(formatReportPdfDateDisplay(val))}</span>`);
    }

    if (type === 'DATETIME' && val) {
        return fieldRow(encName, `<span>${escapeHtml(formatReportPdfDateTimeValue(val))}</span>`);
    }

    if (type === 'TIME' && val && String(val) !== 'Invalid date') {
        return fieldRow(encName, `<span>${escapeHtml(formatReportPdfTimeDisplay(val))}</span>`);
    }

    if (type === 'SELECT' || type === 'DROPDOWN') {
        return fieldRow(encName, selectValuePill(name, val));
    }

    if (type === 'NUMBER' || type === 'PERCENTAGE' || type === 'CURRENCY' || type === 'INTEGER' || type === 'DECIMAL') {
        if (val === '' || val == null) return fieldRow(encName, `<span></span>`);
        return fieldRow(encName, `<span>${escapeHtml(val)}</span>`);
    }

    if (type === 'CHECKLIST' && val) {
        return fieldRow(encName, `<span>${formatChecklistForPdf(val)}</span>`);
    }

    if (type === 'TABLE' && val) {
        return fieldRow(encName, formatTableForPdf(val));
    }

    if (type === 'GPS' || type === 'LOCATION' || type === 'GEO') {
        if (!val) return fieldRow(encName, `<span></span>`);
        let text = String(val);
        try {
            const o = JSON.parse(String(val));
            if (o && typeof o === 'object') text = JSON.stringify(o);
        } catch {
            /* keep string */
        }
        return fieldRow(encName, `<span style="white-space:pre-wrap;">${escapeHtml(text)}</span>`);
    }

    if (type === 'SIGNATURE' && val) {
        const s = String(val).trim();
        if (/^data:image\//i.test(s) || /^https?:\/\//i.test(s)) {
            try {
                const buf = await loadImageBufferForPdf(s);
                const uri = await imageBufferToJpegDataUri(buf);
                return fieldRow(
                    encName,
                    `<span><img alt="" style="max-width:220px;max-height:120px;" src="${escapeAttr(uri)}" /></span>`,
                );
            } catch {
                return fieldRow(encName, `<span>${escapeHtml(s.slice(0, 200))}</span>`);
            }
        }
        return fieldRow(encName, `<span style="white-space:pre-wrap;">${escapeHtml(s)}</span>`);
    }

    if (type === 'IMAGES' || type === 'FILE' || type === 'FILES') {
        return await buildImagesBlock(name, val);
    }

    if (type === 'VIDEOS' || type === 'VIDEO' || type === 'AUDIO') {
        const urls = parseReportMediaList(val);
        if (!urls.length) return '';
        let links = '';
        for (const file of urls) {
            const href = escapeAttr(file);
            links += `<div class="images-item"><a href="${href}">${escapeHtml(file)}</a></div>`;
        }
        return `
          <div class="field-row">
            <div class="field-label">${encName}</div>
            <div class="field-value"></div>
          </div>
          <div class="images">${links}</div>`;
    }

    if (val !== '' && val != null && String(val).trim() !== '') {
        if (typeof val === 'object') {
            return fieldRow(
                encName,
                `<pre style="margin:0;font-size:12px;white-space:pre-wrap;">${formatJsonPretty(val)}</pre>`,
            );
        }
        return fieldRow(encName, `<span style="white-space:pre-wrap;">${escapeHtml(val)}</span>`);
    }

    return '';
}

function beforeAfterPhotoSortKey(name: unknown): number {
    const label = normalizeBeforeAfterPhotoLabel(String(name || ''));
    if (label === 'Before Photos') return 0;
    if (label === 'After Photos') return 1;
    return 2;
}

async function convertHtmlToPdf(
    row: any,
    rItems: any,
    rowNumber: number,
    options?: { asBuffer?: boolean },
): Promise<any> {
    normalizePdfTaskSiteFields(row);
    const withTotals = applyComplianceResultTotals(
        Array.isArray(rItems) ? rItems : [],
    );
    const newItems = ensurePdfSiteReportItems(row, withTotals).slice().sort((a: any, b: any) => {
        const byOrder = (+a?.order || 0) - (+b?.order || 0);
        if (byOrder !== 0) return byOrder;
        return beforeAfterPhotoSortKey(a?.name) - beforeAfterPhotoSortKey(b?.name);
    });
    if (!row.reports?.length && newItems.length) {
        row.reports = newItems;
    }
    const templatePath = resolveReportPdfTemplatePath();
    let html = fs.readFileSync(templatePath, 'utf8');
    console.log('1. convert to pdf', { templatePath, items: newItems.length });

    const legacyLogoUrl = 'http://3.104.215.45:8001/public/upload/files/logo-a8a4.png';
    const logoDataUri = await resolveReportPdfLogoDataUri();
    if (logoDataUri) {
        if (html.includes('{{LOGO_URL}}')) {
            html = html.replace(/\{\{LOGO_URL\}\}/g, escapeAttr(logoDataUri));
        }
        html = html.split(legacyLogoUrl).join(escapeAttr(logoDataUri));
    } else if (html.includes('{{LOGO_URL}}')) {
        html = html.replace(
            /<img class="logo"[^>]*\/>/i,
            '<!-- report logo not configured -->',
        );
    }

    const auditLayout = isSafetyAuditPdf(row, newItems);
    const incidentLayout = isIncidentReportPdf(row, newItems);
    const complianceCounts = countComplianceResultValues(newItems);
    const overallAssessment = findOverallAssessmentLabel(newItems);

    // Dedicated WHS mockup HTML — does not use the generic table template.
    if (incidentLayout) {
        const built = await buildIncidentReportHtml(row, newItems, {
            formatDate: formatReportPdfDateDisplay,
            formatTime: formatReportPdfTimeDisplay,
            formatDateTime: formatReportPdfDateTimeValue,
            submittedByLabel: getReportPdfSubmittedByLabel,
            siteName: (r, items) =>
                resolvePdfSiteName(r, items.find(isPdfSiteNameItem)),
            siteAddress: (r, items) =>
                resolvePdfSiteAddress(r, items.find(isPdfSiteAddressItem)),
            referenceDateLabel: (r, items) =>
                getReportPdfReferenceMoment(r, items).format(REPORT_PDF_DATE_FORMAT),
            parseMediaUrls: parseReportMediaList,
            logoDataUri,
            resolveImageDataUri: async (src: string) => {
                const buf = await loadImageBufferForPdf(src);
                return imageBufferToJpegDataUri(buf);
            },
        });
        return publishReportPdf(
            built.html,
            {
                title: built.title,
                submittedBy: getReportPdfSubmittedByLabel(row),
                submittedStamp: formatReportPdfSubmittedStamp(row, newItems),
                rowNumber,
            },
            options,
        );
    }

    const scorecardHtml =
        complianceCounts.total > 0
            ? buildComplianceScorecardHtml(complianceCounts, overallAssessment)
            : '';
    let content = ``;
    if (newItems.length > 0) {
        const checkNote = newItems.find((c: any) => c.name === 'Note');
        if (checkNote) {
            content += `
            <div class="row">
                <div class="item100"><b>${escapeHtml(checkNote.value)}</b></div>
            </div>`;
        }
        const fieldOpts = {
            hasNoteHeader: !!checkNote,
            reportItems: newItems,
            auditLayout,
        };
        let lastSection = '';
        for (const it of newItems) {
            const section = getReportFieldSection(it, row);
            if (section && section !== lastSection) {
                let sectionMeta = '';
                if (auditLayout) {
                    const inSection = newItems.filter(
                        (x: any) => getReportFieldSection(x, row) === section,
                    );
                    const yn = countYesNoValues(inSection);
                    const cc = countComplianceResultValues(inSection);
                    if (cc.total > 0) {
                        sectionMeta = `<span class="section-head-meta">${cc.c} C · ${cc.nc} NC · ${cc.na} NA</span>`;
                    } else if (yn.total > 0) {
                        sectionMeta = `<span class="section-head-meta">${yn.yes}/${yn.total} Yes</span>`;
                    }
                }
                content += `<div class="section-head"><span>${escapeHtml(section)}</span>${sectionMeta}</div>`;
                lastSection = section;
            }
            content += await renderReportField(row, it, fieldOpts);
        }
    }

    const title =
        row?.reportTemplate?.name ||
        (row?.type && String(row.type).toUpperCase() !== 'CUSTOM'
            ? 'Completed task report'
            : 'Report');
    const reportWhen = getReportPdfReferenceMoment(row, newItems);
    const severityLevel = getReportSeverityLevel(newItems);
    const severityLabel =
        severityLevel === 'low'
            ? 'Low'
            : severityLevel === 'medium'
              ? 'Medium'
              : severityLevel === 'high'
                ? 'High'
                : severityLevel === 'critical'
                  ? 'Critical'
                  : '';
    const auditCounts = auditLayout ? countYesNoValues(newItems) : null;
    let titleBarClass = getTitleBarClassForSeverity(severityLevel);
    if (complianceCounts.total > 0) {
        titleBarClass = getTitleBarClassForCompliance(complianceCounts);
    } else if (auditLayout && auditCounts) {
        titleBarClass = getTitleBarClassForAudit(auditCounts);
    }
    const metaBadge = severityLabel
        ? `<div class="report-severity">Severity: ${escapeHtml(severityLabel)}</div>`
        : complianceCounts.total > 0
          ? `<div class="report-severity">${complianceCounts.c} C · ${complianceCounts.nc} NC · ${complianceCounts.na} NA</div>`
          : auditCounts && auditCounts.total > 0
            ? `<div class="report-severity">${auditCounts.yes} Yes · ${auditCounts.no} No</div>`
            : '';
    const contentClass = [
        auditLayout ? 'tcontent--audit' : '',
        complianceCounts.total > 0 ? 'tcontent--compliance' : '',
    ]
        .filter(Boolean)
        .map((c) => ` ${c}`)
        .join('');

    html = html.replace('{{TITLE_BAR_CLASS}}', titleBarClass);
    html = html.replace('{{TITLE}}', escapeHtml(title));
    html = html.replace('{{SUBTITLE}}', '');
    // Header shows date only (time appears in report body fields).
    html = html.replace('{{CUR_DATE}}', escapeHtml(reportWhen.format(REPORT_PDF_DATE_FORMAT)));
    html = html.replace('{{SEVERITY_BADGE}}', metaBadge);
    html = html.replace('{{SCORECARD}}', scorecardHtml);
    html = html.replace('{{CONTENT_CLASS}}', contentClass);
    html = html.replace('{{CONTENT}}', content);

    return publishReportPdf(
        html,
        {
            title,
            submittedBy: getReportPdfSubmittedByLabel(row),
            submittedStamp: formatReportPdfSubmittedStamp(row, newItems),
            rowNumber,
        },
        options,
    );
}

async function publishReportPdf(
    html: string,
    meta: { title: string; submittedBy: string; submittedStamp: string; rowNumber: string | number },
    options?: { asBuffer?: boolean },
): Promise<any> {
    const isWindows = process.platform === 'win32';
    const execPath =
        process.env.PUPPETEER_EXECUTABLE_PATH?.trim() ||
        process.env.CHROME_PATH?.trim() ||
        (!isWindows ? '/usr/bin/chromium' : undefined);

    let browser: any;
    try {
        browser = await puppeteer.launch({
            headless: 'new',
            ignoreHTTPSErrors: true,
            defaultViewport: null,
            ignoreDefaultArgs: ['--disable-extensions'],
            ...(execPath ? { executablePath: execPath } : {}),
            args: [
                '--disable-infobars',
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-gpu=False',
                '--window-size=1600,900',
                '--start-maximized',
            ],
            timeout: 30_000,
            protocolTimeout: 60_000,
        });
    } catch (e) {
        console.error('Puppeteer launch failed', e);
        throw e;
    }

    await sleep(500);
    const page = await browser.newPage();
    console.log('2 convert to pdf');
    if (!/charset/i.test(html)) {
        html = html.replace(/<head>/i, '<head><meta charset="UTF-8">');
    }
    await page.setContent(html, { waitUntil: 'load', timeout: 120_000 });

    // Same basename pattern as S3 (`report_<timestamp>.pdf`) so stored URLs stay consistent.
    const reportPdfFileName = `report_${Date.now()}.pdf`;
    const relativePdfPath = path.join('public', 'pdf', reportPdfFileName).replace(/\\/g, '/');
    const localPdfPath = path.join(getPublicRoot(), 'pdf', reportPdfFileName);

    await fs.promises.mkdir(path.dirname(localPdfPath), { recursive: true });

    // Estimate pages from content height so we can drop Chromium trailing blank pages.
    const contentHeightPx = await page.evaluate(() => {
        const el = document.body;
        return Math.max(el.scrollHeight, el.offsetHeight, document.documentElement.scrollHeight || 0);
    });

    // Must match body marker from template-incident.html — never match CSS class names in template.html.
    const isIncidentPdf = /data-s360-incident-whs\s*=\s*["']1["']/.test(html);
    const pdfOptsBase = {
        path: localPdfPath,
        format: 'A4' as const,
        // Must stay false (or supply empty templates). Chromium's default
        // header prints locale date/time like "9/10/26, 11:54 AM" over the report.
        displayHeaderFooter: false,
        printBackground: true,
        preferCSSPageSize: false,
        // Leave room for pdf-lib footer (title ~y40, submitted ~y26, id ~y14, green rule ~y48).
        margin: isIncidentPdf
            ? { top: '12mm', bottom: '14mm', left: '10mm', right: '10mm' }
            : { top: '28px', bottom: '58px', left: '22px', right: '22px' },
    };

    console.log('3 convert to pdf');
    let pdfDoc: PDFDocument;
    try {
        if (isIncidentPdf) {
            // Exactly 2 pages like the React IncidentReport layout.
            let chosen: PDFDocument | null = null;
            for (const scale of [1, 0.96, 0.92, 0.88, 0.84, 0.8]) {
                await page.pdf({ ...pdfOptsBase, scale });
                const bytes = await fs.promises.readFile(localPdfPath);
                const doc = await PDFDocument.load(bytes);
                console.log('incident pdf scale', scale, 'pages', doc.getPageCount());
                chosen = doc;
                if (doc.getPageCount() <= 2) break;
            }
            pdfDoc = chosen!;
            while (pdfDoc.getPageCount() > 2) {
                pdfDoc.removePage(pdfDoc.getPageCount() - 1);
            }
        } else {
            await page.pdf(pdfOptsBase);
            const documentAsBytes = await fs.promises.readFile(localPdfPath);
            pdfDoc = await PDFDocument.load(documentAsBytes);
            // A4 ~842pt tall; usable content ~842 - top/bottom margins (~86pt) ≈ 756pt ≈ 1008px @ 96dpi.
            const approxContentPxPerPage = 980;
            const expectedFromHeight = Math.max(1, Math.ceil(contentHeightPx / approxContentPxPerPage));
            // CSS page-break-before / break-before:page creates extra print pages that scrollHeight
            // does not account for. Height-only trim was dropping sections 3–5 from monthly PDFs.
            const forcedBreaks = (
                html.match(/page-break-before\s*:\s*always|break-before\s*:\s*page/gi) || []
            ).length;
            const expectedPages = Math.max(
                expectedFromHeight,
                forcedBreaks > 0 ? forcedBreaks + 1 : 1,
            );
            console.log(
                'pdf pages before trim',
                pdfDoc.getPageCount(),
                'contentHeightPx',
                contentHeightPx,
                'expectedFromHeight',
                expectedFromHeight,
                'forcedBreaks',
                forcedBreaks,
                'expected',
                expectedPages,
            );
            if (forcedBreaks === 0) {
                while (pdfDoc.getPageCount() > expectedPages && pdfDoc.getPageCount() > 1) {
                    pdfDoc.removePage(pdfDoc.getPageCount() - 1);
                }
            } else {
                // Keep every Chromium page — height estimates under-count CSS page breaks and were
                // cutting monthly reports off after section 2.
                console.log('pdf skip height trim (forced page breaks present)');
            }
        }
    } finally {
        await browser.close().catch(() => undefined);
    }

    const numberOfPages = pdfDoc.getPageCount();
    console.log('pdf pages after trim', numberOfPages);
    for (let i = 0; i < numberOfPages; i++) {
        const pg = pdfDoc.getPages()[i];
        if (pg) {
            const pageSize = pg.getSize();
            if (isIncidentPdf) {
                // Incident HTML footer already includes Submitted by / Page X of Y.
            } else {
                const bottomX = pageSize.width - 70;
                pg.drawText(`Page ${i + 1}`, { x: bottomX, y: 14, size: 8 });
                pg.drawText(normalizeUnicodeForPdf(meta.title), { x: 30, y: 40, size: 8 });
                pg.drawText(
                    `Submitted by: ${normalizeUnicodeForPdf(meta.submittedBy)} @ ${meta.submittedStamp}`,
                    {
                        x: 30,
                        y: 26,
                        size: 8,
                    },
                );
                pg.drawText(
                    `Submitted Id: ${meta.rowNumber} Your Partner in Facilities www.servicelink.net.au`,
                    {
                        x: 30,
                        y: 14,
                        size: 8,
                    },
                );
                pg.drawLine({
                    start: { x: 10, y: 48 },
                    end: { x: pageSize.width - 10, y: 48 },
                    thickness: 2,
                    color: rgb(0.21, 0.66, 0),
                    opacity: 0.75,
                });
            }
        }
    }

    const pdfBytes = await pdfDoc.save();
    const finalBuffer = Buffer.from(pdfBytes);

    // On-demand download: return bytes only — do not store/upload to AWS.
    if (options?.asBuffer) {
        await fs.promises.unlink(localPdfPath).catch(() => undefined);
        return finalBuffer;
    }

    if (shouldUploadReportPdfsToS3()) {
        try {
            const url = await uploadBufferToS3(
                finalBuffer,
                reportPdfFileName,
                'application/pdf',
                reportPdfFileName,
            );
            await fs.promises.unlink(localPdfPath).catch(() => undefined);
            return url;
        } catch (e) {
            console.error('PDF S3 upload failed', e);
            await fs.promises.unlink(localPdfPath).catch(() => undefined);
            throw e instanceof Error ? e : new Error(String(e));
        }
    }

    await fs.promises.writeFile(localPdfPath, finalBuffer);
    return joinPublicUrl(config.BASE_UPLOAD_URL || '', relativePdfPath);
}

/** Same report PDF chrome as a site report: logo, green title bar, field rows, footer. */
async function convertReportLayoutPdf(input: {
    title: string;
    dateLabel: string;
    contentHtml: string;
    subtitle?: string;
    submittedBy?: string;
    rowNumber?: string | number;
    asBuffer?: boolean;
}) {
    const templatePath = resolveReportPdfTemplatePath();
    let html = fs.readFileSync(templatePath, 'utf8');
    const legacyLogoUrl = 'http://3.104.215.45:8001/public/upload/files/logo-a8a4.png';
    const logoDataUri = await resolveReportPdfLogoDataUri();
    if (logoDataUri) {
        if (html.includes('{{LOGO_URL}}')) {
            html = html.replace(/\{\{LOGO_URL\}\}/g, escapeAttr(logoDataUri));
        }
        html = html.split(legacyLogoUrl).join(escapeAttr(logoDataUri));
    } else if (html.includes('{{LOGO_URL}}')) {
        html = html.replace(/<img class="logo"[^>]*\/>/i, '<!-- report logo not configured -->');
    }
    const title = String(input.title || 'Report');
    const subtitle = String(input.subtitle || '').replace(/\s+/g, ' ').trim();
    const subtitleHtml = subtitle
        ? `<div class="report-subtitle">${escapeHtml(subtitle)}</div>`
        : '';
    html = html.replace('{{TITLE_BAR_CLASS}}', 'title-bar');
    html = html.replace('{{TITLE}}', escapeHtml(title));
    html = html.replace('{{SUBTITLE}}', subtitleHtml);
    html = html.replace('{{CUR_DATE}}', escapeHtml(input.dateLabel || ''));
    html = html.replace('{{SEVERITY_BADGE}}', '');
    html = html.replace('{{SCORECARD}}', '');
    html = html.replace('{{CONTENT_CLASS}}', ' tcontent--monthly');
    html = html.split('{{CONTENT}}').join(input.contentHtml || '');
    return publishReportPdf(
        html,
        {
            title,
            submittedBy: input.submittedBy || 'ServiceLink',
            submittedStamp: input.dateLabel || '',
            rowNumber: input.rowNumber ?? '',
        },
        { asBuffer: !!input.asBuffer },
    );
}

function dataURItoBlob(dataURI) {
    // convert base64/URLEncoded data component to raw binary data held in a string
    var byteString;

    if (dataURI.split(',')[0].indexOf('base64') >= 0)
        byteString = atob(dataURI.split(',')[1]);
    else
        byteString = unescape(dataURI.split(',')[1]);

    // separate out the mime component
    var mimeString = dataURI.split(',')[0].split(':')[1].split(';')[0];

    // write the bytes of the string to a typed array
    var ia = new Uint8Array(byteString.length);
    for (var i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
    }

    return new Blob([ia], { type: mimeString });
}


export {
    Chr4,
    uploadImageToS3,
    IsEmptyOrUndefined,
    customHttpCode,
    Chr6,
    editFileName,
    imageFileFilter,
    synUserInfoToRedisV2,
    removeAccents,
    makeOTP,
    convertToSlug,
    convertNumber,
    fGetParm,
    convertHtmlToPdf,
    convertReportLayoutPdf,
}