import React from 'react';

export type ProfessorBookIconSize = 20 | 24 | 32 | 48;

export type ProfessorBookIconProps = {
  /** Pixel size — 20 sidebar, 24 actions, 32 heading, 48 hero */
  size?: ProfessorBookIconSize;
  /** primary = #146438, white = sidebar active, inherit = currentColor */
  variant?: 'primary' | 'white' | 'inherit';
  /** Soft green tile behind the icon (SVG itself stays transparent) */
  withBackground?: boolean;
  className?: string;
  title?: string;
};

/**
 * Minimal professor + open book for Toolbox Talks / Toolbox Admin.
 * Outline only — no lectern, audience, or board.
 */
export function ProfessorBookIcon({
  size = 24,
  variant = 'primary',
  withBackground = false,
  className,
  title,
}: ProfessorBookIconProps) {
  const color =
    variant === 'white' ? '#ffffff' : variant === 'inherit' ? 'currentColor' : '#146438';

  const svg = (
    <svg
      className={withBackground ? undefined : className}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {/* Head */}
      <circle cx="12" cy="5.25" r="2.6" />
      {/* Shoulders / torso */}
      <path d="M6.2 14.8c.2-2.7 2.5-4.3 5.8-4.3s5.6 1.6 5.8 4.3" />
      {/* V-neck */}
      <path d="M10.15 11.05 12 13.35 13.85 11.05" />
      {/* Tie (solid) */}
      <path
        d="M12 11.55 13.05 12.85 12 14.15 10.95 12.85Z"
        fill={color}
        stroke="none"
      />
      {/* Open book — left page */}
      <path d="M4 16.1c2.4-1.35 4.9-1.95 8-1.95v7.35c-2.7-.05-5.2.55-8 1.85V16.1Z" />
      {/* Open book — right page */}
      <path d="M20 16.1c-2.4-1.35-4.9-1.95-8-1.95v7.35c2.7-.05 5.2.55 8 1.85V16.1Z" />
      {/* Text lines — left */}
      <path d="M6.35 17.55h3.1" />
      <path d="M6.35 19.15h2.45" />
      {/* Text lines — right */}
      <path d="M14.55 17.55h3.1" />
      <path d="M15.2 19.15h2.45" />
    </svg>
  );

  if (!withBackground) return svg;

  const pad = Math.round(size * 0.35);
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size + pad,
        height: size + pad,
        borderRadius: 8,
        background: '#E5F3EA',
        color: '#146438',
        flexShrink: 0,
      }}
      aria-hidden={title ? undefined : true}
    >
      {svg}
    </span>
  );
}

export default ProfessorBookIcon;
