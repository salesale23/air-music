import { useTranslation } from "@/languages";

export const WARNING_TOOLTIP_KEY = "badges.warning_tooltip";

interface SymbolProps {
  size?: number;
  className?: string;
}

function SizedSymbol({
  label,
  size,
  className,
  children,
}: SymbolProps & { label: string; children: React.ReactNode }) {
  return (
    <span data-tooltip={label} title={label} aria-label={label} role="img" className={className} style={{ display: "inline-flex", width: size, height: size, flexShrink: 0 }}>
      {children}
    </span>
  );
}

/** Yellow warning triangle shown when the app is minimized / a feature is unstable. */
export function WarningSymbol({ size = 16, className }: SymbolProps) {
  const { t } = useTranslation();
  const label = t(WARNING_TOOLTIP_KEY);
  return (
    <SizedSymbol label={label} size={size} className={className}>
      <svg viewBox="0 0 64 64" width="100%" height="100%" fill="none" aria-hidden="true"><path d="M32 6 60 54H4L32 6Z" fill="#FFD60A" stroke="#111111" strokeWidth="3" strokeLinejoin="round" /><rect x="29.5" y="24" width="5" height="16" rx="2.5" fill="#111111" /><circle cx="32" cy="47" r="3.2" fill="#111111" /></svg>
    </SizedSymbol>
  );
}

/** Owner (ADE) symbol — distinct gold-on-black seal, only for the app owner. */
export function OwnerSymbol({ size = 16, className }: SymbolProps) {
  const { t } = useTranslation();
  const label = t("badges.owner_ade");
  return (
    <SizedSymbol label={label} size={size} className={className}>
      <svg viewBox="0 0 64 64" width="100%" height="100%" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="#111111" /><circle cx="32" cy="32" r="28" stroke="#FFD60A" strokeWidth="4" /><path d="M22 44V20h7.2c4.6 0 7.3 2.3 7.3 6.1 0 2.7-1.4 4.6-3.8 5.5L38 44h-6.2l-4.2-11H26v11h-4Zm4-14.6h2.9c2.1 0 3.3-1.1 3.3-3 0-1.8-1.2-2.9-3.3-2.9H26v5.9Z" fill="#FFD60A" /><path d="M43 20h4v13.7l-4 4.3V20Z" fill="#FFD60A" /></svg>
    </SizedSymbol>
  );
}

/** Beta Tester symbol — distinct violet B seal, different from the owner seal. */
export function BetaTesterSymbol({ size = 16, className }: SymbolProps) {
  const { t } = useTranslation();
  const label = t("badges.beta_tester");
  return (
    <SizedSymbol label={label} size={size} className={className}>
      <svg viewBox="0 0 64 64" width="100%" height="100%" fill="none" aria-hidden="true"><path d="M32 4 56 18v28L32 60 8 46V18L32 4Z" fill="#7C5CFF" /><path d="M24 42V22h8.4c4.2 0 6.8 2 6.8 5.4 0 2.2-1.1 3.7-3 4.5 2.7.7 4.2 2.3 4.2 4.8 0 3.5-2.8 5.3-7 5.3H24Zm4.2-11.7h3.7c2 0 3.1-1 3.1-2.7 0-1.6-1.1-2.6-3.1-2.6h-3.7v5.7Z" fill="#FFFFFF" /></svg>
    </SizedSymbol>
  );
}

/** Shows the signed-in user's status symbol: Owner (ADE) / Beta Tester / none. */
export function UserStatusSymbol({ username, size = 16, isBetaTester = false }: { username?: string | null; size?: number; isBetaTester?: boolean }) {
  const name = (username ?? "").trim().toLowerCase().replace(/@air\.local$/i, "");
  if (name === "ade") return <OwnerSymbol size={size} />;
  if (isBetaTester) return <BetaTesterSymbol size={size} />;
  return null;
}
