import type { CSSProperties } from 'react';

interface IconProps {
  /** Material Symbols ligature name, e.g. "mic" */
  name: string;
  /** Filled variant (FILL 1), as used throughout the Stitch export */
  fill?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function Icon({ name, fill, className = '', style }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-outlined ${className}`}
      style={fill ? { fontVariationSettings: "'FILL' 1", ...style } : style}
    >
      {name}
    </span>
  );
}
