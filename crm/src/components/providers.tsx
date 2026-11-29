"use client";
import * as React from "react";
import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} forcedTheme="dark">
        <TooltipProvider delayDuration={150}>
          {children}
          <Toaster
            theme="dark"
            position="top-right"
            toastOptions={{
              classNames: {
                toast:
                  "bg-card/95 backdrop-blur-xl border border-black/10 text-foreground shadow-elevated",
                title: "text-foreground font-medium",
                description: "text-muted-foreground",
              },
            }}
          />
        </TooltipProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
