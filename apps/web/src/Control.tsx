import type { ReactNode } from 'react';

/** Focusable unavailable controls expose the same explanation to keyboard and pointer users. */
export function Control({
  label,
  children,
  onClick,
  unavailable,
  pressed,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  unavailable?: boolean;
  pressed?: boolean;
}) {
  const description = unavailable ? label + ' (unavailable)' : label;
  return (
    <button
      type="button"
      className="control"
      aria-label={description}
      aria-disabled={unavailable}
      aria-pressed={pressed}
      onClick={unavailable ? undefined : onClick}
    >
      {children}
      <span aria-hidden="true" className="tip">
        {description}
      </span>
    </button>
  );
}
