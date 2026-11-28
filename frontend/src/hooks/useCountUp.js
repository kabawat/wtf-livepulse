import { useEffect, useRef, useState } from 'react';

export function useCountUp(target, duration = 400) {
  const num = Number(target);
  const safeTarget = Number.isFinite(num) ? num : 0;
  const [display, setDisplay] = useState(safeTarget);
  const prevRef = useRef(safeTarget);

  useEffect(() => {
    const startVal = prevRef.current;
    if (startVal === safeTarget) {
      setDisplay(safeTarget);
      return undefined;
    }

    let rafId = null;
    const startTime = performance.now();

    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - (1 - progress) ** 3;
      const current = startVal + (safeTarget - startVal) * eased;
      setDisplay(Math.round(current));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = safeTarget;
      }
    }

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      prevRef.current = safeTarget;
    };
  }, [safeTarget, duration]);

  return Number.isFinite(num) ? display : null;
}
