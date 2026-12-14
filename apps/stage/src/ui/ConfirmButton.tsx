import { useEffect, useState, type ReactNode } from 'react';

/**
 * A button for things that can't be undone mid-service (delete, reset): the first tap only
 * asks, a second tap within 3 seconds does it.
 */
export function ConfirmButton({
  className,
  onConfirm,
  ask,
  children,
  disabled,
}: {
  className?: string;
  onConfirm: () => void;
  ask: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = window.setTimeout(() => setAsking(false), 3000);
    return () => window.clearTimeout(t);
  }, [asking]);
  return (
    <button
      className={`${className ?? 'btn'}${asking ? ' on' : ''}`}
      disabled={disabled}
      onClick={() => {
        if (asking) {
          setAsking(false);
          onConfirm();
        } else setAsking(true);
      }}
    >
      {asking ? ask : children}
    </button>
  );
}
