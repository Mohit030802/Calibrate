"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

/**
 * Custom styled dropdown menu matching Calibrate's spatial HUD & dark mode design.
 *
 * Options shape: { value: string | number, label: string, sublabel?: string, badge?: string, icon?: Component }
 */
export default function Dropdown({
  value,
  onChange,
  options = [],
  placeholder = "Select…",
  ariaLabel,
  variant = "pill", // "pill" | "field"
  icon: LeadingIcon,
  align = "left", // "left" | "right"
  searchable,
  searchPlaceholder = "Filter options…",
  className = "",
  menuClassName = "",
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(-1);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);
  const listboxId = useId();

  const showSearch = searchable ?? options.length >= 6;

  const selected = useMemo(
    () => options.find((o) => String(o.value) === String(value)),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel && o.sublabel.toLowerCase().includes(q)) ||
        (o.badge && String(o.badge).toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setQuery("");
      }
    }
    function onKeyDown(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        setQuery("");
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const idx = filtered.findIndex((o) => String(o.value) === String(value));
    setActiveIdx(idx >= 0 ? idx : filtered.length > 0 ? 0 : -1);
    if (showSearch) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open, showSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || activeIdx < 0 || !listRef.current) return;
    const item = listRef.current.children[activeIdx];
    item?.scrollIntoView?.({ block: "nearest" });
  }, [activeIdx, open]);

  function selectOption(opt) {
    if (!opt) return;
    onChange?.(opt.value);
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  }

  function handleKeyDown(e) {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : -1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIdx(filtered.length ? 0 : -1);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIdx(filtered.length ? filtered.length - 1 : -1);
    } else if (e.key === "Enter" && activeIdx >= 0 && filtered[activeIdx]) {
      e.preventDefault();
      selectOption(filtered[activeIdx]);
    }
  }

  const isPill = variant === "pill";
  const TriggerIcon = selected?.icon || LeadingIcon;

  return (
    <div ref={rootRef} className={`relative ${isPill ? "inline-block" : "block w-full"} ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
        className={
          isPill
            ? `hud-pill group max-w-[280px] justify-between gap-2 py-1.5 font-mono text-xs font-semibold ${
                open ? "border-ink ring-2 ring-ink/10 dark:ring-ink/20" : ""
              } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`
            : `flex w-full items-center justify-between gap-2 rounded-xl border bg-surface px-3.5 py-2.5 text-left text-sm font-medium text-ink shadow-sm transition-all ${
                open
                  ? "border-ink ring-2 ring-ink/10 dark:ring-ink/20"
                  : "border-hairline hover:border-hairline-strong"
              } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`
        }
      >
        <span className="flex min-w-0 items-center gap-2">
          {TriggerIcon && (
            <TriggerIcon
              size={isPill ? 13 : 15}
              className="shrink-0 text-ink-muted transition-colors group-hover:text-ink"
            />
          )}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          {selected?.badge && isPill && (
            <span className="hidden shrink-0 rounded-full bg-canvas px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted sm:inline-block">
              {selected.badge}
            </span>
          )}
        </span>
        <ChevronDown
          size={isPill ? 13 : 15}
          className={`shrink-0 text-ink-subtle transition-transform duration-200 ${
            open ? "rotate-180 text-ink" : "group-hover:text-ink-muted"
          }`}
        />
      </button>

      {open && (
        <div
          className={`animate-fade-up absolute top-full z-50 mt-2 overflow-hidden rounded-2xl border border-hairline bg-surface/95 shadow-[0_18px_48px_rgba(20,20,19,0.16)] backdrop-blur-xl dark:shadow-[0_20px_56px_rgba(0,0,0,0.65)] ${
            isPill ? "min-w-[260px] max-w-[min(340px,90vw)]" : "w-full"
          } ${align === "right" ? "right-0" : "left-0"} ${menuClassName}`}
          onKeyDown={handleKeyDown}
        >
          {showSearch && (
            <div className="flex items-center gap-2 border-b border-hairline px-3 py-2">
              <Search size={13} className="shrink-0 text-ink-subtle" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-ink-subtle"
              />
            </div>
          )}

          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-64 overflow-y-auto p-1.5"
          >
            {filtered.map((opt, idx) => {
              const isSelected = String(opt.value) === String(value);
              const isActive = idx === activeIdx;
              const OptIcon = opt.icon;

              return (
                <li key={String(opt.value)} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => selectOption(opt)}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                      isSelected
                        ? "bg-signal-soft/60 text-ink dark:bg-signal-soft/70"
                        : isActive
                          ? "bg-canvas text-ink"
                          : "text-ink hover:bg-canvas"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {OptIcon && (
                        <OptIcon
                          size={14}
                          className={`shrink-0 ${isSelected ? "text-signal" : "text-ink-muted"}`}
                        />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`truncate ${
                            isPill ? "font-mono text-xs" : "text-sm"
                          } ${isSelected ? "font-semibold text-ink" : "font-medium text-ink"}`}
                        >
                          {opt.label}
                        </div>
                        {opt.sublabel && (
                          <div className="truncate font-mono text-[10.5px] text-ink-muted">
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {opt.badge && (
                        <span className="rounded-full border border-hairline bg-surface-subtle px-2 py-0.5 font-mono text-[10px] font-medium text-ink-muted">
                          {opt.badge}
                        </span>
                      )}
                      <span className="grid h-4 w-4 place-items-center">
                        {isSelected && <Check size={13} className="text-signal" strokeWidth={2.5} />}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}

            {filtered.length === 0 && (
              <li className="px-3 py-5 text-center font-mono text-xs text-ink-subtle">
                No matching options
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
