"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

export type FlashType = "success" | "error" | "info" | "warning";

export type FlashMessage = {
  id: string;
  type: FlashType;
  text: string;
  createdAt: number;
};

type FlashContextValue = {
  flashes: FlashMessage[];
  history: FlashMessage[];
  pushFlash: (type: FlashType, text: string) => string;
  dismissFlash: (id: string) => void;
  clearFlashes: () => void;
};

const FlashContext = createContext<FlashContextValue | null>(null);

const HISTORY_LIMIT = 20;

function createId() {
  return `flash-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function FlashbarProvider({ children }: { children: React.ReactNode }) {
  const [flashes, setFlashes] = useState<FlashMessage[]>([]);
  const [history, setHistory] = useState<FlashMessage[]>([]);

  const pushFlash = useCallback((type: FlashType, text: string) => {
    const message: FlashMessage = {
      id: createId(),
      type,
      text,
      createdAt: Date.now(),
    };
    setFlashes((current) => [...current, message]);
    setHistory((current) => [message, ...current].slice(0, HISTORY_LIMIT));
    return message.id;
  }, []);

  const dismissFlash = useCallback((id: string) => {
    setFlashes((current) => current.filter((item) => item.id !== id));
  }, []);

  const clearFlashes = useCallback(() => {
    setFlashes([]);
  }, []);

  const value = useMemo(
    () => ({
      flashes,
      history,
      pushFlash,
      dismissFlash,
      clearFlashes,
    }),
    [flashes, history, pushFlash, dismissFlash, clearFlashes]
  );

  return (
    <FlashContext.Provider value={value}>{children}</FlashContext.Provider>
  );
}

export function useFlashbar() {
  const context = useContext(FlashContext);
  if (!context) {
    throw new Error("useFlashbar must be used within FlashbarProvider");
  }
  return context;
}

/** Optional hook for components that may render outside the console shell. */
export function useOptionalFlashbar() {
  return useContext(FlashContext);
}
