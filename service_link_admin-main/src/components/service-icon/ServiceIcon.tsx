import React from 'react';
import './service-icon.css';

type IconProps = { className?: string; size?: number };

/** Validated icon registry keys (persistable in PostgreSQL later). */
export const SERVICE_ICON_KEYS = [
  'car-park',
  'pressure-washing',
  'painting',
  'reactive-maintenance',
  'sanitary',
  'pest-control',
  'general-maintenance',
  'office-admin',
  'ground-maintenance',
  'roof-gutter',
  'public-amenities',
  'plumbing',
  'fire',
  'electrical',
  'hvac',
  'solar',
  'commercial-cleaning',
  'clipboard',
] as const;

export type ServiceIconKey = (typeof SERVICE_ICON_KEYS)[number];

export function isServiceIconKey(value: unknown): value is ServiceIconKey {
  return typeof value === 'string' && (SERVICE_ICON_KEYS as readonly string[]).includes(value);
}

function Svg({ children, className, size = 22 }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

function IconCarPark(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M9 16V8h4.5a3 3 0 0 1 0 6H9" />
    </Svg>
  );
}

function IconWaves(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M2 6c1.5 1.5 3.5 1.5 5 0s3.5-1.5 5 0 3.5 1.5 5 0" />
      <path d="M2 12c1.5 1.5 3.5 1.5 5 0s3.5-1.5 5 0 3.5 1.5 5 0" />
      <path d="M2 18c1.5 1.5 3.5 1.5 5 0s3.5-1.5 5 0 3.5 1.5 5 0" />
    </Svg>
  );
}

function IconPaintRoller(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3" y="3" width="12" height="7" rx="1.5" />
      <path d="M15 6h2a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1h-3" />
      <path d="M12 11v8a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2" />
    </Svg>
  );
}

function IconWrench(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </Svg>
  );
}

function IconHand(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
      <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
      <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.67a2 2 0 0 1 2.76-2.88L7 19" />
    </Svg>
  );
}

function IconBug(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m8 2 1.88 1.88" />
      <path d="M14.12 3.88 16 2" />
      <path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6" />
      <path d="M12 20v-9" />
      <path d="M6.53 9C4.6 8.8 3 7.1 3 5" />
      <path d="M6 13H2" />
      <path d="M3 21c0-2.1 1.7-3.9 3.8-4" />
      <path d="M20.97 5c0 2.1-1.6 3.8-3.5 4" />
      <path d="M22 13h-4" />
      <path d="M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </Svg>
  );
}

function IconHammer(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" />
      <path d="M17.64 15 22 10.64" />
      <path d="m20.91 11.7-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91" />
    </Svg>
  );
}

function IconBriefcase(props: IconProps) {
  return (
    <Svg {...props}>
      <rect width="20" height="14" x="2" y="7" rx="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </Svg>
  );
}

function IconTrees(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z" />
      <path d="M7 16v6" />
      <path d="M13 19v3" />
      <path d="M12 19h8.3a1 1 0 0 0 .66-1.75l-3.15-2.67a1 1 0 0 1-.01-1.52l3.16-2.68a1 1 0 0 0-.66-1.75H14a3 3 0 0 0-2 5.5" />
    </Svg>
  );
}

function IconHouse(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Svg>
  );
}

function IconRestroom(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="5" r="2" />
      <path d="M6 22v-6H4.5a1.5 1.5 0 0 1-1.4-2l1.4-4.5A2 2 0 0 1 6.4 8h3.2a2 2 0 0 1 1.9 1.5L13 14a1.5 1.5 0 0 1-1.4 2H10v6" />
      <circle cx="17" cy="5" r="2" />
      <path d="M15 9h4l1.5 5H20v8h-2v-5h-2v5h-2v-8h-.5L15 9z" />
      <path d="M12 3v18" />
    </Svg>
  );
}

function IconDroplets(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z" />
      <path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97" />
    </Svg>
  );
}

function IconFlame(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </Svg>
  );
}

function IconZap(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
    </Svg>
  );
}

function IconFan(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10.827 16.379a6.082 6.082 0 0 1-8.618-7.017l5.412 1.45a6.082 6.082 0 0 1 7.017-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.017l-5.412-1.45a6.082 6.082 0 0 1-7.017 8.618l1.45-5.412Z" />
      <path d="M12 12v.01" />
    </Svg>
  );
}

function IconSun(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </Svg>
  );
}

function IconBrush(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08" />
      <path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z" />
    </Svg>
  );
}

function IconClipboard(props: IconProps) {
  return (
    <Svg {...props}>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </Svg>
  );
}

type ServiceIconFn = (props: IconProps) => JSX.Element;

const ICON_BY_KEY: Record<ServiceIconKey, ServiceIconFn> = {
  'car-park': IconCarPark,
  'pressure-washing': IconWaves,
  painting: IconPaintRoller,
  'reactive-maintenance': IconWrench,
  sanitary: IconHand,
  'pest-control': IconBug,
  'general-maintenance': IconHammer,
  'office-admin': IconBriefcase,
  'ground-maintenance': IconTrees,
  'roof-gutter': IconHouse,
  'public-amenities': IconRestroom,
  plumbing: IconDroplets,
  fire: IconFlame,
  electrical: IconZap,
  hvac: IconFan,
  solar: IconSun,
  'commercial-cleaning': IconBrush,
  clipboard: IconClipboard,
};

const NAME_MAP: { match: RegExp; key: ServiceIconKey }[] = [
  { match: /public amenities|amenities cleaning/i, key: 'public-amenities' },
  { match: /car\s*park|parking\s*lot/i, key: 'car-park' },
  { match: /pressure\s*wash/i, key: 'pressure-washing' },
  { match: /paint/i, key: 'painting' },
  { match: /reactive|adhoc|ad-hoc/i, key: 'reactive-maintenance' },
  { match: /sanitary|hygiene/i, key: 'sanitary' },
  { match: /pest/i, key: 'pest-control' },
  { match: /office\s*admin/i, key: 'office-admin' },
  { match: /ground maintenance|grounds/i, key: 'ground-maintenance' },
  { match: /roof|gutter/i, key: 'roof-gutter' },
  { match: /commercial cleaning/i, key: 'commercial-cleaning' },
  { match: /electrical/i, key: 'electrical' },
  { match: /plumb/i, key: 'plumbing' },
  { match: /hvac|air.?cond|heating/i, key: 'hvac' },
  { match: /fire/i, key: 'fire' },
  { match: /solar/i, key: 'solar' },
  { match: /general maintenance/i, key: 'general-maintenance' },
  { match: /\bcleaning\b/i, key: 'commercial-cleaning' },
  { match: /maintenance/i, key: 'general-maintenance' },
];

export function resolveServiceIconKey(
  serviceName?: string | null,
  iconKey?: string | null,
): ServiceIconKey {
  if (isServiceIconKey(iconKey)) return iconKey;
  const key = String(serviceName || '').trim();
  for (const row of NAME_MAP) {
    if (row.match.test(key)) return row.key;
  }
  return 'clipboard';
}

export function ServiceIconGlyph({
  serviceName,
  iconKey,
  size = 22,
  className,
}: {
  serviceName?: string | null;
  iconKey?: string | null;
  size?: number;
  className?: string;
}) {
  const key = resolveServiceIconKey(serviceName, iconKey);
  const Icon = ICON_BY_KEY[key] || IconClipboard;
  return <Icon size={size} className={className} />;
}

export function ServiceIcon({
  serviceName,
  iconKey,
  className,
  showName = true,
  size = 22,
}: {
  serviceName?: string | null;
  /** Validated registry key from DB when present. */
  iconKey?: string | null;
  className?: string;
  showName?: boolean;
  size?: number;
}) {
  const name = String(serviceName || '').trim() || 'Service';

  return (
    <span className={`svc-icon-cell${className ? ` ${className}` : ''}`}>
      <span className="svc-icon-badge" aria-hidden>
        <ServiceIconGlyph serviceName={name} iconKey={iconKey} size={size} />
      </span>
      {showName ? <span className="svc-icon-name">{name}</span> : null}
    </span>
  );
}

export default ServiceIcon;
