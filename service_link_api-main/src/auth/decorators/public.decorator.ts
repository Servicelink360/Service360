import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Skip global JwtAuthGuard — login, forgot-password, marketing, magic links only. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
