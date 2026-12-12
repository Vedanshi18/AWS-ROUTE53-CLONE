"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type EscapeHandler = () => void;
type CreateAction = () => void;

type ShortcutsContextValue = {
  registerCreateAction: (action: CreateAction | null) => void;
  pushEscapeHandler: (handler: EscapeHandler) => void;
  popEscapeHandler: (handler: EscapeHandler) => void;
  openHelp: () => void;
};

const ShortcutsContext = createContext<ShortcutsContextValue | null>(null);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

const SHORTCUT_ROWS = [
  { keys: "/", description: "Focus the search field on this page" },
  { keys: "N", description: "Open the create form (Hosted Zones / DNS Records)" },
  { keys: "Esc", description: "Close the open modal or this help dialog" },
  { keys: "?", description: "Show keyboard shortcuts" },
] as const;

export function ShortcutsProvider({ children }: { children: React.ReactNode }) {
  const createActionRef = useRef<CreateAction | null>(null);
  const escapeStackRef = useRef<EscapeHandler[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);

  const registerCreateAction = useCallback((action: CreateAction | null) => {
    createActionRef.current = action;
  }, []);

  const pushEscapeHandler = useCallback((handler: EscapeHandler) => {
    escapeStackRef.current = [...escapeStackRef.current, handler];
  }, []);

  const popEscapeHandler = useCallback((handler: EscapeHandler) => {
    escapeStackRef.current = escapeStackRef.current.filter(
      (item) => item !== handler
    );
  }, []);

  const openHelp = useCallback(() => {
    setHelpOpen(true);
  }, []);

  const closeHelp = useCallback(() => {
    setHelpOpen(false);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const typing = isEditableTarget(event.target);

      if (event.key === "Escape") {
        event.preventDefault();
        if (helpOpen) {
          closeHelp();
          return;
        }
        const stack = escapeStackRef.current;
        const top = stack[stack.length - 1];
        if (top) {
          top();
        }
        return;
      }

      if (typing) {
        return;
      }

      if (event.key === "/" && !event.shiftKey) {
        const search = document.querySelector<HTMLInputElement>(
          "[data-shortcut-search]"
        );
        if (search && !search.disabled) {
          event.preventDefault();
          search.focus();
          search.select();
        }
        return;
      }

      if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
        event.preventDefault();
        openHelp();
        return;
      }

      if (event.key === "n" || event.key === "N") {
        const action = createActionRef.current;
        if (action) {
          event.preventDefault();
          action();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [closeHelp, helpOpen, openHelp]);

  const value = useMemo(
    () => ({
      registerCreateAction,
      pushEscapeHandler,
      popEscapeHandler,
      openHelp,
    }),
    [registerCreateAction, pushEscapeHandler, popEscapeHandler, openHelp]
  );

  return (
    <ShortcutsContext.Provider value={value}>
      {children}
      {helpOpen ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="keyboard-shortcuts-title"
            className="w-full max-w-md border border-aws-sidebar-border bg-aws-content shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-aws-sidebar-border px-4 py-3">
              <h2
                id="keyboard-shortcuts-title"
                className="text-base font-semibold text-aws-text"
              >
                Keyboard shortcuts
              </h2>
              <button
                type="button"
                onClick={closeHelp}
                className="text-sm text-aws-text-secondary hover:text-aws-text"
              >
                Close
              </button>
            </div>
            <div className="px-4 py-4">
              <p className="mb-3 text-sm text-aws-text-secondary">
                Shortcuts are ignored while typing in inputs, text areas, or
                selects (except Escape).
              </p>
              <ul className="space-y-2">
                {SHORTCUT_ROWS.map((row) => (
                  <li
                    key={row.keys}
                    className="flex items-start justify-between gap-4 border border-aws-sidebar-border px-3 py-2"
                  >
                    <span className="text-sm text-aws-text">{row.description}</span>
                    <kbd className="shrink-0 border border-aws-sidebar-border bg-aws-sidebar px-2 py-0.5 font-mono text-xs text-aws-text">
                      {row.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </ShortcutsContext.Provider>
  );
}

export function useShortcuts() {
  const context = useContext(ShortcutsContext);
  if (!context) {
    throw new Error("useShortcuts must be used within ShortcutsProvider");
  }
  return context;
}

export function useCreateShortcut(action: CreateAction | null) {
  const { registerCreateAction } = useShortcuts();

  useEffect(() => {
    registerCreateAction(action);
    return () => registerCreateAction(null);
  }, [action, registerCreateAction]);
}

export function useEscapeShortcut(active: boolean, handler: EscapeHandler) {
  const { pushEscapeHandler, popEscapeHandler } = useShortcuts();
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!active) {
      return;
    }
    const wrapped = () => handlerRef.current();
    pushEscapeHandler(wrapped);
    return () => popEscapeHandler(wrapped);
  }, [active, pushEscapeHandler, popEscapeHandler]);
}
