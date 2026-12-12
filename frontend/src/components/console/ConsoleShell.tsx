"use client";

import { useState } from "react";
import { ShortcutsProvider } from "@/components/shortcuts/ShortcutsProvider";
import SideNav from "./SideNav";
import TopHeader from "./TopHeader";

type ConsoleShellProps = {
  children: React.ReactNode;
};

export default function ConsoleShell({ children }: ConsoleShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <ShortcutsProvider>
      <div className="flex min-h-full flex-col bg-aws-page">
        <TopHeader onMenuClick={() => setMobileNavOpen(true)} />
        <div className="flex min-h-0 flex-1">
          <SideNav
            open={mobileNavOpen}
            onClose={() => setMobileNavOpen(false)}
          />
          <main className="min-w-0 flex-1 overflow-x-auto">
            <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8">
              {children}
            </div>
          </main>
        </div>
      </div>
    </ShortcutsProvider>
  );
}
