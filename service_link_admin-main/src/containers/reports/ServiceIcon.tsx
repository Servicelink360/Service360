/**
 * Re-export shared ServiceIcon so New Reports / Faults stay in sync
 * with Services directory and other modules.
 */
export {
  ServiceIcon,
  ServiceIconGlyph,
  resolveServiceIconKey,
  SERVICE_ICON_KEYS,
  isServiceIconKey,
} from '@app/components/service-icon/ServiceIcon';
export type { ServiceIconKey } from '@app/components/service-icon/ServiceIcon';
export { ServiceIcon as default } from '@app/components/service-icon/ServiceIcon';
