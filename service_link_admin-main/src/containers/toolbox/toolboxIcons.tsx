import React from 'react';

/** Lucide-style stroke icons matching Toolbox Admin mock. */
type IconProps = { className?: string; title?: string };

function Svg({ children, className, title }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

/** Three workers with hard hats — page heading */
export function IconHardHatCrew(props: IconProps) {
  return (
    <Svg {...props}>
      {/* left worker */}
      <circle cx="6.5" cy="8.2" r="2.1" />
      <path d="M4.2 6.4c.6-.9 1.3-1.4 2.3-1.4s1.7.5 2.3 1.4" />
      <path d="M3.2 20v-2.2a3.3 3.3 0 0 1 3.3-3.3h0" />
      {/* center worker */}
      <circle cx="12" cy="7.2" r="2.4" />
      <path d="M9.4 5.2c.7-1.1 1.6-1.7 2.6-1.7s1.9.6 2.6 1.7" />
      <path d="M8.2 20v-2.4A3.8 3.8 0 0 1 12 13.8a3.8 3.8 0 0 1 3.8 3.8V20" />
      {/* right worker */}
      <circle cx="17.5" cy="8.2" r="2.1" />
      <path d="M15.2 6.4c.6-.9 1.3-1.4 2.3-1.4s1.7.5 2.3 1.4" />
      <path d="M20.8 20v-2.2a3.3 3.3 0 0 0-3.3-3.3h0" />
    </Svg>
  );
}

/** Clipboard with checklist — Total Talks */
export function IconClipboardList(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </Svg>
  );
}

/** Calendar with clock — Scheduled */
export function IconCalendarClock(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.5" />
      <path d="M16 2v4" />
      <path d="M8 2v4" />
      <path d="M3 10h8" />
      <circle cx="17" cy="17" r="4" />
      <path d="M17 15.5v1.5l1 1" />
    </Svg>
  );
}

/** Plain calendar — Schedule tab / View Calendar */
export function IconCalendar(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4" />
      <path d="M8 2v4" />
      <path d="M3 10h18" />
    </Svg>
  );
}

/** File text — Talks tab */
export function IconFileText(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
      <path d="M10 9H8" />
    </Svg>
  );
}

/** Single person — Single Sessions */
export function IconUser(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </Svg>
  );
}

/** Group of people — Signed Off / Group Sessions */
export function IconUsers(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </Svg>
  );
}

/** Hourglass — Pending metric */
export function IconHourglass(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 2h14" />
      <path d="M5 22h14" />
      <path d="M19 2v2c0 2.8-1.7 5.2-4.2 6.2L12 12l2.8 1.8C17.3 14.8 19 17.2 19 20v2" />
      <path d="M5 2v2c0 2.8 1.7 5.2 4.2 6.2L12 12l-2.8 1.8C6.7 14.8 5 17.2 5 20v2" />
    </Svg>
  );
}

/** Clock — Pending status pill */
export function IconClock(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </Svg>
  );
}

/** Badge / award with check — Fully Signed */
export function IconBadgeCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
      <path d="m9 12 2 2 4-4" />
    </Svg>
  );
}

/** Download — Export */
export function IconDownload(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </Svg>
  );
}

/** Chevron down */
export function IconChevronDown(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

/** Plus */
export function IconPlus(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </Svg>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </Svg>
  );
}

export function IconMapPin(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </Svg>
  );
}

export function IconFilter(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
    </Svg>
  );
}

export function IconEye(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  );
}

export function IconPencil(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </Svg>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </Svg>
  );
}


export function IconCheckCircle(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </Svg>
  );
}

/** Lucide hard-hat — Working at Heights / PPE */
export function IconHardHat(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5" />
      <path d="M14 6a6 6 0 0 1 6 6v3" />
      <path d="M4 15v-3a6 6 0 0 1 6-6" />
      <rect x="2" y="15" width="20" height="4" rx="1" />
    </Svg>
  );
}

/** Shield + droplet — Chemical Handling (mock). */
export function IconShieldDroplet(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="M12 16.5a2.4 2.4 0 0 0 2.4-2.4c0-.7-.35-1.35-1.05-1.9S12.2 10.7 12 10c-.2.7-.65 1.45-1.35 2-.7.55-1.05 1.2-1.05 1.9a2.4 2.4 0 0 0 2.4 2.4z" />
    </Svg>
  );
}

/** @deprecated alias — chemical uses shield+droplet now */
export function IconShieldLeaf(props: IconProps) {
  return <IconShieldDroplet {...props} />;
}

/** Lucide triangle-alert — Incident / Hazard */
export function IconAlertTriangle(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </Svg>
  );
}

/** Lucide leaf — Environmental Awareness */
export function IconLeaf(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </Svg>
  );
}

export function IconChevronLeft(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m15 18-6-6 6-6" />
    </Svg>
  );
}

export function IconChevronRight(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m9 18 6-6-6-6" />
    </Svg>
  );
}

