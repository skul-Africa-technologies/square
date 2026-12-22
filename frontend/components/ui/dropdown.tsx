"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefCallback,
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Check, ChevronDown, Search } from "lucide-react";
import clsx from "clsx";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

const FADE_MS = 150;
const VIEWPORT_GUTTER = 8;

type SurfaceRole = "menu" | "listbox";
type Placement = "bottom" | "top";
type Align = "start" | "end";

export type MenuItem = {
  id: string;
  label: string;
  href?: string;
  icon?: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
  selected?: boolean;
  radio?: boolean;
  separatorBefore?: boolean;
  onSelect?: () => void;
};

export type MenuTriggerProps = {
  ref: RefCallback<HTMLElement>;
  onClick: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  open: boolean;
  controls: string;
  hasPopup: SurfaceRole;
};

type MenuProps = {
  trigger: (props: MenuTriggerProps) => ReactNode;
  ariaLabel: string;
  items?: MenuItem[];
  children?: ReactNode | ((close: (restoreFocus?: boolean) => void) => ReactNode);
  anchorRef?: React.RefObject<HTMLElement | null>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  surfaceRole?: SurfaceRole;
  surfaceId?: string;
  placement?: Placement;
  align?: Align;
  minWidth?: number;
  focusOnOpen?: boolean;
  toggleOnTriggerClick?: boolean;
  restoreFocusOnClose?: boolean;
  surfaceClassName?: string;
  surfaceStyle?: React.CSSProperties;
  surfaceTestId?: string;
};

type Position = { top: number; left: number; minWidth: number };

function useControllableOpen(openProp?: boolean, onOpenChange?: (open: boolean) => void) {
  const [internalOpen, setInternalOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : internalOpen;
  const setOpen = useCallback((next: boolean) => {
    if (!controlled) setInternalOpen(next);
    onOpenChange?.(next);
  }, [controlled, onOpenChange]);
  return [open, setOpen] as const;
}

function useFade(open: boolean) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (open) {
      setRendered(true);
      frame = requestAnimationFrame(() => setVisible(true));
    } else if (rendered) {
      setVisible(false);
      timer = setTimeout(() => setRendered(false), FADE_MS);
    }
    return () => {
      cancelAnimationFrame(frame);
      if (timer) clearTimeout(timer);
    };
  }, [open, rendered]);

  return { rendered, visible };
}

function usePopoverPosition(
  open: boolean,
  triggerRef: React.RefObject<HTMLElement | null>,
  panelRef: React.RefObject<HTMLElement | null>,
  placement: Placement,
  align: Align,
  requestedMinWidth: number,
) {
  const [position, setPosition] = useState<Position | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    const update = () => {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger || !panel) return;

      const rect = trigger.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const maxWidth = Math.max(0, viewportWidth - VIEWPORT_GUTTER * 2);
      const minWidth = Math.min(maxWidth, Math.max(rect.width, requestedMinWidth));
      const panelWidth = Math.min(maxWidth, Math.max(panel.offsetWidth, minWidth));
      const panelHeight = Math.min(panel.scrollHeight, viewportHeight * 0.6);
      const below = viewportHeight - rect.bottom - VIEWPORT_GUTTER;
      const above = rect.top - VIEWPORT_GUTTER;
      const openAbove = placement === "top"
        ? above >= panelHeight || above > below
        : panelHeight > below && above > below;
      const top = openAbove
        ? Math.max(VIEWPORT_GUTTER, rect.top - panelHeight - 6)
        : Math.min(viewportHeight - panelHeight - VIEWPORT_GUTTER, rect.bottom + 6);
      const rawLeft = align === "end" ? rect.right - panelWidth : rect.left;
      const left = Math.max(VIEWPORT_GUTTER, Math.min(rawLeft, viewportWidth - panelWidth - VIEWPORT_GUTTER));
      setPosition({ top, left, minWidth });
    };

    update();
    const frame = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
    };
  }, [align, open, placement, requestedMinWidth, triggerRef, panelRef]);

  return position;
}

function useCloseOnOutside(
  open: boolean,
  triggerRef: React.RefObject<HTMLElement | null>,
  panelRef: React.RefObject<HTMLElement | null>,
  close: (restoreFocus: boolean) => void,
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close(false);
    };
    const onScrollIntent = (event: Event) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close(false);
    };
    const onKeyScroll = (event: KeyboardEvent) => {
      if (!["ArrowDown", "ArrowUp", "PageDown", "PageUp", " "].includes(event.key)) return;
      const target = event.target as HTMLElement;
      if (target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      onScrollIntent(event);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("wheel", onScrollIntent, { capture: true, passive: true });
    window.addEventListener("touchmove", onScrollIntent, { capture: true, passive: true });
    document.addEventListener("keydown", onKeyScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("wheel", onScrollIntent, true);
      window.removeEventListener("touchmove", onScrollIntent, true);
      document.removeEventListener("keydown", onKeyScroll, true);
    };
  }, [close, open, panelRef, triggerRef]);
}

function useRouteClose(open: boolean, close: (restoreFocus: boolean) => void) {
  const pathname = usePathname();
  const previous = useRef(pathname);

  useLayoutEffect(() => {
    if (previous.current !== pathname) {
      previous.current = pathname;
      if (open) close(false);
    }
  }, [close, open, pathname]);
}

function focusableItems(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return [];
  return [...panel.querySelectorAll<HTMLElement>(
    '[role="menuitem"], [role="menuitemradio"], [role="option"]',
  )].filter((item) => !item.hasAttribute("disabled") && item.getAttribute("aria-disabled") !== "true");
}

function useTypeahead(items: HTMLElement[], currentIndex: number, setCurrentIndex: (index: number) => void) {
  const search = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return useCallback((key: string) => {
    search.current += key.toLocaleLowerCase();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { search.current = ""; }, 600);
    const ordered = [...items.slice(currentIndex + 1), ...items.slice(0, currentIndex + 1)];
    const match = ordered.find((item) => item.textContent?.trim().toLocaleLowerCase().startsWith(search.current));
    if (!match) return;
    const index = items.indexOf(match);
    setCurrentIndex(index);
    match.focus();
  }, [currentIndex, items, setCurrentIndex]);
}

export function Menu({
  trigger,
  ariaLabel,
  items,
  children,
  anchorRef,
  open: openProp,
  onOpenChange,
  surfaceRole = "menu",
  surfaceId,
  placement = "bottom",
  align = "start",
  minWidth = 0,
  focusOnOpen = true,
  toggleOnTriggerClick = true,
  restoreFocusOnClose = true,
  surfaceClassName,
  surfaceStyle,
  surfaceTestId,
}: MenuProps) {
  const [open, setOpen] = useControllableOpen(openProp, onOpenChange);
  const generatedId = useId().replaceAll(":", "");
  const id = surfaceId ?? `menu-${generatedId}`;
  const internalTriggerRef = useRef<HTMLElement>(null);
  const triggerRef = anchorRef ?? internalTriggerRef;
  const panelRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [itemNodes, setItemNodes] = useState<HTMLElement[]>([]);
  const { rendered, visible } = useFade(open);
  const position = usePopoverPosition(rendered, triggerRef, panelRef, placement, align, minWidth);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus && restoreFocusOnClose) requestAnimationFrame(() => triggerRef.current?.focus());
  }, [restoreFocusOnClose, setOpen]);
  const changeOpen = useCallback((next: boolean) => {
    if (next) setOpen(true);
    else close(true);
  }, [close, setOpen]);
  useCloseOnOutside(open, triggerRef, panelRef, close);
  useRouteClose(open, close);

  useEffect(() => {
    if (!open || !focusOnOpen) return;
    const frame = requestAnimationFrame(() => {
      const itemsNow = focusableItems(panelRef.current);
      const selected = itemsNow.findIndex((item) => item.getAttribute("aria-selected") === "true" || item.getAttribute("aria-checked") === "true");
      const next = selected >= 0 ? selected : 0;
      setItemNodes(itemsNow);
      setActiveIndex(next);
      itemsNow[next]?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusOnOpen, open, rendered]);

  const setActive = useCallback((index: number) => {
    setActiveIndex(index);
    itemNodes[index]?.focus();
  }, [itemNodes]);
  const typeahead = useTypeahead(itemNodes, activeIndex, setActive);

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) {
      if (event.key === "Escape") { event.preventDefault(); close(true); }
      return;
    }
    const currentItems = focusableItems(panelRef.current);
    if (currentItems.length === 0) {
      if (event.key === "Escape") { event.preventDefault(); close(true); }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setItemNodes(currentItems);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const focusedIndex = currentItems.indexOf(document.activeElement as HTMLElement);
      setActive((focusedIndex + direction + currentItems.length) % currentItems.length);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setItemNodes(currentItems);
      setActive(event.key === "Home" ? 0 : currentItems.length - 1);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      setItemNodes(currentItems);
      const focusedIndex = currentItems.indexOf(document.activeElement as HTMLElement);
      setActiveIndex(Math.max(0, focusedIndex));
      typeahead(event.key);
    }
  };

  const triggerProps: MenuTriggerProps = {
    ref: (node) => { triggerRef.current = node; },
    onClick: () => { if (toggleOnTriggerClick) changeOpen(!open); },
    onKeyDown: (event) => {
      if (!toggleOnTriggerClick || (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter" && event.key !== " ")) return;
      if (!open) {
        event.preventDefault();
        changeOpen(true);
      }
    },
    open,
    controls: id,
    hasPopup: surfaceRole,
  };

  const content = items?.map((item) => (
    <div key={item.id}>
      {item.separatorBefore && <div role="separator" className="my-1 border-t border-[#222c27]" />}
      {item.href ? (
        <Link
          href={item.href}
          role={item.radio ? "menuitemradio" : "menuitem"}
          aria-checked={item.radio ? item.selected : undefined}
          aria-disabled={item.disabled || undefined}
          tabIndex={item.disabled ? -1 : 0}
          onClick={(event) => {
            if (item.disabled) { event.preventDefault(); return; }
            close(true);
            item.onSelect?.();
          }}
          className={clsx(
            "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#38c0ff] md:min-h-10",
            item.disabled && "cursor-not-allowed text-muted opacity-50",
            item.destructive && "text-red-400 hover:bg-[#18211c]",
            item.selected && !item.destructive && "bg-[#18211c] text-lime",
            !item.disabled && !item.selected && !item.destructive && "text-[#F5F7F2] hover:bg-[#18211c]",
          )}
        >
          {item.icon && <span className="shrink-0 text-muted [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>}
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.selected && <Check className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />}
        </Link>
      ) : (
        <button
          type="button"
          role={item.radio ? "menuitemradio" : "menuitem"}
          aria-checked={item.radio ? item.selected : undefined}
          aria-disabled={item.disabled || undefined}
          disabled={item.disabled}
          tabIndex={item.disabled ? -1 : 0}
          onClick={() => { close(true); item.onSelect?.(); }}
          className={clsx(
            "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#38c0ff] md:min-h-10",
            item.disabled && "cursor-not-allowed text-muted opacity-50",
            item.destructive && "text-red-400 hover:bg-[#18211c]",
            item.selected && !item.destructive && "bg-[#18211c] text-lime",
            !item.disabled && !item.selected && !item.destructive && "text-[#F5F7F2] hover:bg-[#18211c]",
          )}
        >
          {item.icon && <span className="shrink-0 text-muted [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>}
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.selected && <Check className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />}
        </button>
      )}
    </div>
  ));

  return (
    <>
      {trigger(triggerProps)}
      {rendered && typeof document !== "undefined" && createPortal(
        <div
          ref={panelRef}
          id={id}
          data-testid={surfaceTestId}
          role={surfaceRole}
          aria-label={ariaLabel}
          aria-orientation="vertical"
          onKeyDown={onPanelKeyDown}
          className={clsx(
            "fixed z-dropdown max-h-[60vh] overflow-y-auto rounded-xl border p-1 shadow-xl outline-none glass-surface",
            surfaceClassName,
          )}
          style={{
            top: position?.top ?? 0,
            left: position?.left ?? 0,
            zIndex: "var(--z-dropdown)",
            minWidth: position?.minWidth ?? minWidth,
            maxWidth: "calc(100vw - 16px)",
            maxHeight: "60vh",
            overflowY: "auto",
            color: "#F5F7F2",
            backgroundColor: "transparent",
            borderColor: "rgba(255,255,255,0.08)",
            opacity: position && visible ? 1 : 0,
            visibility: position ? "visible" : "hidden",
            pointerEvents: position && visible ? "auto" : "none",
            transition: `opacity ${FADE_MS}ms ease-out`,
            ...surfaceStyle,
          }}
        >
          {items ? content : typeof children === "function" ? children(close) : children}
        </div>,
        document.body,
      )}
    </>
  );
}

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

type SelectProps = {
  id?: string;
  name?: string;
  "aria-label"?: string;
  value?: string;
  defaultValue?: string;
  selectedLabel?: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  options: SelectOption[];
  leadingIcon?: ReactNode;
  placeholder?: string;
  disabled?: boolean;
  error?: string | boolean;
  className?: string;
  searchable?: boolean;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  loading?: boolean;
  loadingMessage?: string;
  emptyMessage?: string;
  title?: string;
};

export function Select({
  id,
  name,
  "aria-label": ariaLabel,
  value: valueProp,
  defaultValue,
  selectedLabel,
  onChange,
  onBlur,
  options,
  leadingIcon,
  placeholder = "Select an option",
  disabled = false,
  error,
  className,
  searchable = false,
  searchValue,
  onSearchChange,
  loading = false,
  loadingMessage = "Searching…",
  emptyMessage = "No options",
  title,
}: SelectProps) {
  const [internalValue, setInternalValue] = useState(defaultValue ?? "");
  const value = valueProp ?? internalValue;
  const selected = options.find((option) => option.value === value);
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [query, setQuery] = useState(searchValue ?? "");
  const [activeIndex, setActiveIndex] = useState(0);
  const [sheetRendered, setSheetRendered] = useState(false);
  const [sheetVisible, setSheetVisible] = useState(false);
  const sheetTouchStart = useRef<number | null>(null);
  const sheetTypeahead = useRef("");
  const sheetTypeaheadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const idFromHook = useId().replaceAll(":", "");
  const listId = `select-${id ?? idFromHook}`;
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  const currentQuery = searchValue ?? query;
  const visibleOptions = options.filter((option) =>
    !searchable || option.label.toLocaleLowerCase().includes(currentQuery.toLocaleLowerCase()),
  );
  const activeOptions = visibleOptions.filter((option) => !option.disabled);
  const currentActive = activeOptions[Math.min(activeIndex, Math.max(0, activeOptions.length - 1))];

  useEffect(() => () => {
    if (sheetTypeaheadTimer.current) clearTimeout(sheetTypeaheadTimer.current);
  }, []);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  const updateQuery = (next: string) => {
    setQuery(next);
    onSearchChange?.(next);
    setActiveIndex(0);
  };

  const openSelect = () => {
    if (disabled) return;
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const wouldNotFit = options.filter((option) => !option.disabled).length * 44 + (searchable ? 60 : 0) > window.innerHeight * 0.6;
    const useSheet = isMobile && (options.filter((option) => !option.disabled).length > 5 || wouldNotFit);
    setSheet(useSheet);
    if (searchable && searchValue === undefined) setQuery("");
    const selectedIndex = activeOptions.findIndex((option) => option.value === value);
    setActiveIndex(Math.max(0, selectedIndex));
    setOpen(true);
  };

  const choose = (option: SelectOption) => {
    if (option.disabled) return;
    if (valueProp === undefined) setInternalValue(option.value);
    onChange?.(option.value);
    close();
  };

  useLayoutEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      if (open) close(false);
    }
  }, [close, open, pathname]);

  useEffect(() => {
    if (open && searchable && !sheet) {
      const frame = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(frame);
    }
  }, [open, searchable, sheet]);

  useEffect(() => {
    if (open && sheet) {
      setSheetRendered(true);
      const frame = requestAnimationFrame(() => {
        setSheetVisible(true);
        if (searchable) searchRef.current?.focus({ preventScroll: true });
        const selectedOption = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
        selectedOption?.scrollIntoView({ block: "nearest" });
        if (!searchable) selectedOption?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (!open && sheetRendered) {
      setSheetVisible(false);
      const timer = setTimeout(() => setSheetRendered(false), FADE_MS);
      return () => clearTimeout(timer);
    }
  }, [open, searchable, sheet, sheetRendered]);

  useEffect(() => {
    if (!open) return;
    if (sheet) {
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = previousOverflow; };
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || listRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [close, open, sheet]);

  useEffect(() => {
    if (!sheet || !open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "Tab") {
        const focusables = sheetRef.current?.querySelectorAll<HTMLElement>(
          'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables?.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close, open, sheet]);

  const moveActive = (direction: 1 | -1) => {
    if (activeOptions.length === 0) return;
    setActiveIndex((index) => (index + direction + activeOptions.length) % activeOptions.length);
  };

  const onSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && currentActive) {
      event.preventDefault();
      choose(currentActive);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const onSheetListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) return;
    if (activeOptions.length === 0) return;
    const focused = event.target as HTMLElement;
    const focusedIndex = activeOptions.findIndex((option) => option.value === focused.dataset.value);
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const next = (Math.max(0, focusedIndex) + direction + activeOptions.length) % activeOptions.length;
      setActiveIndex(next);
      listRef.current?.querySelector<HTMLElement>(`[data-option-index="${next}"]`)?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : activeOptions.length - 1;
      setActiveIndex(next);
      listRef.current?.querySelector<HTMLElement>(`[data-option-index="${next}"]`)?.focus();
    } else if (event.key === "Enter" && focusedIndex >= 0) {
      event.preventDefault();
      choose(activeOptions[focusedIndex]);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      sheetTypeahead.current += event.key.toLocaleLowerCase();
      if (sheetTypeaheadTimer.current) clearTimeout(sheetTypeaheadTimer.current);
      sheetTypeaheadTimer.current = setTimeout(() => { sheetTypeahead.current = ""; }, 600);
      const start = Math.max(0, focusedIndex + 1);
      const ordered = [...activeOptions.slice(start), ...activeOptions.slice(0, start)];
      const match = ordered.find((option) => option.label.toLocaleLowerCase().startsWith(sheetTypeahead.current));
      if (match) {
        const next = activeOptions.indexOf(match);
        setActiveIndex(next);
        listRef.current?.querySelector<HTMLElement>(`[data-option-index="${next}"]`)?.focus();
      }
    }
  };

  const optionNodes = visibleOptions.map((option) => {
    const selectedOption = option.value === value;
    const activeOptionIndex = activeOptions.findIndex((candidate) => candidate.value === option.value);
    return (
      <button
        key={option.value}
        type="button"
        role="option"
        data-option-index={activeOptionIndex}
        data-value={option.value}
        aria-selected={selectedOption}
        aria-disabled={option.disabled || undefined}
        disabled={option.disabled}
        tabIndex={sheet ? 0 : -1}
        onMouseEnter={() => {
          const index = activeOptions.findIndex((candidate) => candidate.value === option.value);
          if (index >= 0) setActiveIndex(index);
        }}
        onClick={() => choose(option)}
        className={clsx(
          "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#38c0ff]",
          option.disabled ? "cursor-not-allowed text-muted opacity-50" :
            selectedOption ? "bg-[#18211c] text-lime" : "text-[#F5F7F2] hover:bg-[#18211c]",
        )}
      >
        <span className="min-w-0 flex-1 truncate">{option.label}</span>
        {option.description && <span className="hidden max-w-[40%] truncate text-xs text-muted sm:block">{option.description}</span>}
        {selectedOption && <Check className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />}
      </button>
    );
  });

  const optionsContent = (
    <>
      {searchable && (
        <div className="sticky top-0 z-sticky bg-[#101410] p-1">
          <label className="flex h-10 items-center gap-2 rounded-lg border border-[#222c27] bg-[#0B0D0B] px-3 focus-within:border-[#38c0ff]">
            <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <input
              ref={searchRef}
              value={currentQuery}
              onChange={(event) => updateQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder="Search"
              aria-label={`Search ${ariaLabel || title || "options"}`}
              className="min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-muted"
            />
          </label>
        </div>
      )}
      {loading && <p role="status" className="px-3 py-3 text-sm text-muted">{loadingMessage}</p>}
      {!loading && visibleOptions.length === 0 && <p role="status" className="px-3 py-3 text-sm text-muted">{emptyMessage}</p>}
      {optionNodes}
    </>
  );

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        name={name}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-invalid={Boolean(error) || undefined}
        onClick={() => open ? close(false) : openSelect()}
        onBlur={onBlur}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
            event.preventDefault();
            if (!open) openSelect();
            else if (event.key === "ArrowDown") moveActive(1);
            else if (event.key === "ArrowUp") moveActive(-1);
            else if (event.key === "Enter" && currentActive) choose(currentActive);
          } else if (event.key.length === 1 && searchable && !event.ctrlKey && !event.metaKey) {
            openSelect();
            updateQuery(event.key);
          }
        }}
        className={clsx(
          "flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#222c27] bg-[#101410] px-3 text-left text-sm text-[#F5F7F2] outline-none focus-visible:border-[#38c0ff] focus-visible:ring-1 focus-visible:ring-[#38c0ff] disabled:cursor-not-allowed disabled:opacity-50",
          error && "border-red-500",
          className,
        )}
      >
        {leadingIcon && <span className="shrink-0 text-muted [&>svg]:h-4 [&>svg]:w-4">{leadingIcon}</span>}
        <span className={clsx("min-w-0 flex-1 truncate", !selected && "text-muted")}>
          {selected?.label ?? (value ? selectedLabel : undefined) ?? placeholder}
        </span>
        <ChevronDown className={clsx("h-4 w-4 shrink-0 text-muted transition-transform duration-150", open && !sheet && "rotate-180")} aria-hidden="true" />
      </button>
      <Menu
          ariaLabel={ariaLabel || title || "Options"}
          surfaceRole="listbox"
          surfaceId={listId}
          open={open && !sheet}
          onOpenChange={(next) => next ? setOpen(true) : close()}
          toggleOnTriggerClick={false}
          focusOnOpen={!searchable}
          anchorRef={triggerRef}
          minWidth={180}
          trigger={() => null}
          surfaceClassName="max-w-[calc(100vw-16px)]"
        >
          <div
            ref={listRef}
            className="max-h-[60vh] overflow-y-auto"
            onKeyDown={(event) => {
              if (event.key === "Enter" && currentActive) {
                event.preventDefault();
                choose(currentActive);
              }
            }}
          >
            {optionsContent}
          </div>
        </Menu>
      {sheetRendered && (
        <OverlayPortal>
          <div
            className="flex min-h-0 flex-1 items-end justify-center bg-black/55"
            onPointerDown={(event) => { if (event.target === event.currentTarget) close(); }}
            style={{ opacity: sheetVisible ? 1 : 0, pointerEvents: sheetVisible ? "auto" : "none", transition: `opacity ${FADE_MS}ms ease-out` }}
          >
            <div
              ref={sheetRef}
              id={`${listId}-sheet`}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${listId}-title`}
              className=              "max-h-[60%] w-full overflow-hidden rounded-t-[var(--sheet-radius)] border border-[rgba(255,255,255,0.08)] glass-surface pb-[env(safe-area-inset-bottom)] text-[#F5F7F2]"
            >
            <div className="flex flex-col items-center px-4 pb-2 pt-3">
              <span
                className="mb-3 h-1 w-10 rounded-full bg-[#303A2D]"
                aria-hidden="true"
                onTouchStart={(event) => { sheetTouchStart.current = event.touches[0]?.clientY ?? null; }}
                onTouchEnd={(event) => {
                  const end = event.changedTouches[0]?.clientY;
                  if (sheetTouchStart.current !== null && end !== undefined && end - sheetTouchStart.current > 48) close();
                  sheetTouchStart.current = null;
                }}
              />
              <h2 id={`${listId}-title`} className="w-full truncate text-left text-sm font-semibold">{title || ariaLabel || placeholder}</h2>
            </div>
            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={ariaLabel || title || "Options"}
              onKeyDown={onSheetListKeyDown}
              className="max-h-[calc(60vh-64px)] overflow-y-auto px-2 pb-2"
            >
              {optionsContent}
            </div>
            </div>
          </div>
        </OverlayPortal>
      )}
      {error && typeof error === "string" && <span className="sr-only" role="alert">{error}</span>}
    </>
  );
}
