import * as react from "react";

const { useCallback, useEffect, useState } = react;

type Size = {
  width: number;
  height: number;
};

export type ElementSize = Size;

type Measured<T extends HTMLElement> = {
  attach: (node: T | null) => void;
  size: Size | null;
};

export type MeasuredElement<T extends HTMLElement> = Measured<T>;

export const useElementSize = <T extends HTMLElement>(): Measured<T> => {
  const [target, setTarget] = useState<T | null>(null);
  const [measured, setMeasured] = useState<Size | null>(null);

  const bind = useCallback((next: T | null) => setTarget(next), []);

  useEffect(() => {
    if (!target || typeof ResizeObserver === "undefined") return;
    const readSize = () => {
      const w = target.offsetWidth;
      const h = target.offsetHeight;
      setMeasured((prev) =>
        prev && prev.width === w && prev.height === h
          ? prev
          : { width: w, height: h },
      );
    };
    readSize();
    const observer = new ResizeObserver(readSize);
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [target]);

  return { attach: bind, size: measured };
};
