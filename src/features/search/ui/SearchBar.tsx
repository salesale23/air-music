import { useEffect, useRef } from "react";
import { cn } from "@/shared/lib";
import { useDebouncedValue } from "./useDebouncedValue";

// Defaults and fixed DOM tokens for the debounced search input.
const DEFAULT_DEBOUNCE_MS = 320;
const INPUT_TYPE = "text";
const SUBMIT_KEY = "Enter";
const WRAPPER_CLASS = "flex w-full items-center gap-[8px]";
const INPUT_CLASS =
  "w-full flex-1 bg-transparent border-none outline-none text-text-primary text-[16px]";

export interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  placeholder?: string;
  debounceMs?: number;
  className?: string;
  autoFocus?: boolean;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  className,
  autoFocus = false,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebouncedValue(value, debounceMs);
  const lastSentRef = useRef(value);

  useEffect(() => {
    const previous = lastSentRef.current;
    if (debounced === previous) return;
    lastSentRef.current = debounced;
    onChange(debounced);
  }, [debounced, onChange]);

  return (
    <div className={cn(WRAPPER_CLASS, className)}>
      <input
        ref={inputRef}
        type={INPUT_TYPE}
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(event) => {
          const nextValue = event.target.value;
          lastSentRef.current = nextValue;
          onChange(nextValue);
        }}
        onKeyDown={(event) => {
          if (event.key !== SUBMIT_KEY) return;
          onSubmit?.(event.currentTarget.value);
        }}
        className={INPUT_CLASS}
      />
    </div>
  );
}

export default SearchBar;
