import type { ReactNode } from "react";
import { PAGE_CENTER_CLASS } from "./pageClasses";

export interface PageMessageProps {
  children: ReactNode;
}

/**
 * Centered one-line message filling the page body, shown when an entity page
 * has nothing to display (missing album or artist, empty liked songs).
 */
export function PageMessage({ children }: PageMessageProps) {
  return (
    <div className={PAGE_CENTER_CLASS}>
      <span className="text-text-secondary">{children}</span>
    </div>
  );
}

export default PageMessage;
