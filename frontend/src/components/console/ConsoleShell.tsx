"use client";

import { useState } from "react";
import { BreadcrumbOverrideProvider } from "@/components/console/BreadcrumbOverrideContext";
import ConsoleBreadcrumbs from "@/components/console/ConsoleBreadcrumbs";
import Flashbar from "@/components/console/Flashbar";
import { FlashbarProvider } from "@/components/console/FlashbarProvider";
import SideNav from "@/components/console/SideNav";
import TopHeader from "@/components/console/TopHeader";
import { ShortcutsProvider } from "@/components/shortcuts/ShortcutsProvider";

type ConsoleShellProps = {
  children: React.ReactNode;
};

export default function ConsoleShell({ children }: ConsoleShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <ShortcutsProvider>
      <FlashbarProvider>
        <BreadcrumbOverrideProvider>
          <div className="flex min-h-full flex-col bg-aws-page">
            <TopHeader onMenuClick={() => setMobileNavOpen(true)} />
            <div className="flex min-h-0 flex-1">
              <SideNav
                open={mobileNavOpen}
                onClose={() => setMobileNavOpen(false)}
              />
              <main className="min-w-0 flex-1 overflow-x-auto bg-aws-page">
                <div className="flex w-full flex-col gap-4 px-5 py-4 sm:px-6 lg:px-8">
                  <ConsoleBreadcrumbs />
                  <Flashbar />
                  <div className="min-w-0 w-full">{children}</div>
                </div>
              </main>
            </div>
          </div>
        </BreadcrumbOverrideProvider>
      </FlashbarProvider>
    </ShortcutsProvider>
  );
}
