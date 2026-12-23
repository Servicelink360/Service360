import React from "react";

/** Lucide BookOpen / Book paths (ISC). Lucide has no BookClosed export; Book is the closed book. */
const LUCIDE_SIZE = 20;
const LUCIDE_STROKE = 1.8;

type LucideIconProps = {
  size?: number;
  color?: string;
};

const lucideSvgProps = (size: number, color: string) => ({
  xmlns: "http://www.w3.org/2000/svg",
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: color,
  strokeWidth: LUCIDE_STROKE,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  style: { display: "block" as const },
});

/** Lucide BookOpen — Read. */
export const ReadDocIcon: React.FC<LucideIconProps> = ({
  size = LUCIDE_SIZE,
  color = "#146438",
}) => (
  <svg {...lucideSvgProps(size, color)}>
    <path d="M12 5v16" />
    <path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" />
  </svg>
);

/** Lucide Book — Unread (closed book). */
export const UnreadDocIcon: React.FC<LucideIconProps> = ({
  size = LUCIDE_SIZE,
  color = "#2169AA",
}) => (
  <svg {...lucideSvgProps(size, color)}>
    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
  </svg>
);
