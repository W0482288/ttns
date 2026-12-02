"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { JourneyStepList } from "./journey-step-list";
import { Logo } from "./logo";

// Stepper-driven navigation: the wizard's steps (not the top bar) are the
// real navigation, so the top bar stays brand + Home and the drawer mirrors
// the sidebar's journey list for mobile.
export function Header() {
  const [open, setOpen] = useState(false);
  // The landing page is pre-journey: like the sidebar, the drawer hides the
  // step list (and its "Reset journey") there.
  const pathname = usePathname();
  const isLanding = pathname === "/";

  // Using React useState and useEffect for the accessibility toggles
  const [dyslexicFont, setDyslexicFont] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [enhancedFocus, setEnhancedFocus] = useState(false);

  // The saved settings are read after hydration, not during render: the server
  // can't read localStorage, so any toggle rendered "on" during render would
  // mismatch its SSR HTML. Synchronizing in an effect is the intentional,
  // hydration-safe pattern here; the set-state-in-effect warnings are expected.
  useEffect(() => {
    const enabled = localStorage.getItem("dyslexic-font") === "true";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
    setDyslexicFont(enabled);

    if (enabled) {
      document.documentElement.dataset.font = "dyslexic";
    } else {
      delete document.documentElement.dataset.font;
    }
  }, []);

  useEffect(() => {
    const enabled = localStorage.getItem("dark-mode") === "true";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
    setDarkMode(enabled);
    document.documentElement.classList.toggle("dark", enabled);
  }, []);

  useEffect(() => {
    const enabled = localStorage.getItem("enhanced-focus") === "true";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
    setEnhancedFocus(enabled);
    document.documentElement.dataset.enhancedFocus = String(enabled);
  }, []);

  function toggleDyslexicFont() {
    const enabled = !dyslexicFont;
    setDyslexicFont(enabled);
    localStorage.setItem("dyslexic-font", String(enabled));

    if (enabled) {
      document.documentElement.dataset.font = "dyslexic";
    } else {
      delete document.documentElement.dataset.font;
    }
  }

  function toggleDarkMode() {
    const enabled = !darkMode;
    setDarkMode(enabled);
    localStorage.setItem("dark-mode", String(enabled));
    document.documentElement.classList.toggle("dark", enabled);
  }

  function toggleEnhancedFocus() {
    const enabled = !enhancedFocus;
    setEnhancedFocus(enabled);
    localStorage.setItem("enhanced-focus", String(enabled));
    document.documentElement.dataset.enhancedFocus = String(enabled);
  }

  return (
    // Sticky so the brand/nav/accessibility toggles stay reachable while the
    // page scrolls; h-16 is the anchor the sticky sidebar nav offsets from.
    <header
      data-profile-route={pathname === "/profile" ? "true" : undefined}
      className="sticky top-0 z-40 h-16 border-b bg-primary px-4 md:px-8 text-primary-foreground"
    >
      <div className="max-w-7xl mx-auto flex h-full w-full items-center justify-between gap-6">
        <div className="font-bold text-xl">
          <Link href="/" className="inline-flex min-h-11 max-h-11 items-center text-primary-foreground hover:no-underline"><Logo className="h-11 w-auto" /></Link>
        </div>
        <nav aria-label="Primary" className="hidden md:block">
          {/* Pill nav: padded hit targets (the app is a11y-focused) with a
              tinted hover, and the current page subtly filled. gap matches
              the padding so hover pills don't visually merge. */}
          <ul className="flex items-center gap-1 text-sm font-medium">
            <li>
              <Link
                href="/"
                aria-current={isLanding ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-md px-3 text-primary-foreground transition-colors hover:bg-primary-foreground/10 hover:no-underline ${
                  isLanding ? "bg-primary-foreground/15" : ""
                }`}
              >
                Home
              </Link>
            </li>
            {/* Same loop "Chart a new path" does: back to the profile form
                (prefilled from the last submission) to run the journey again. */}
            <li>
              <Link
                href="/profile"
                aria-current={pathname === "/profile" ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-md px-3 text-primary-foreground transition-colors hover:bg-primary-foreground/10 hover:no-underline ${
                  pathname === "/profile" ? "bg-primary-foreground/15" : ""
                }`}
              >
                Profile
              </Link>
            </li>
            {/* In its own <li>: a <ul> may only hold list items, and a bare
                button here made screen readers report a broken list. */}
            <li>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button className="flex min-h-11 items-center rounded-md px-3 text-primary-foreground transition-colors hover:bg-primary-foreground/10">
                    Accessibility Settings
                  </button>
                }
              />
              <DropdownMenuContent
                align="end"
                className="w-[380px] max-w-[calc(100vw-2rem)]">
                {/* Dark mode toggle */}
                <DropdownMenuItem
                  role="menuitemcheckbox"
                  aria-checked={darkMode}
                  onClick={toggleDarkMode}
                  className="flex items-center justify-between gap-4 whitespace-nowrap"
                >
                  <span>Dark mode</span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                      darkMode ? "bg-primary" : "bg-muted-foreground/40"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        darkMode ? "translate-x-5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </DropdownMenuItem>
                {/* Dyslexic font toggle */}
                <DropdownMenuItem
                  role="menuitemcheckbox"
                  aria-checked={dyslexicFont}
                  onClick={toggleDyslexicFont}
                  className="flex items-center justify-between gap-4 whitespace-nowrap"
                >
                  <span>Use &quot;OpenDyslexic&quot; font</span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                      dyslexicFont ? "bg-primary" : "bg-muted-foreground/40"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        dyslexicFont ? "translate-x-5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </DropdownMenuItem>
                {/* Enhanced keyboard focus */}
                <DropdownMenuItem
                  role="menuitemcheckbox"
                  aria-checked={enhancedFocus}
                  onClick={toggleEnhancedFocus}
                  className="flex items-center justify-between gap-4 whitespace-nowrap"
                >
                  <span>Enhanced keyboard focus</span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                      enhancedFocus ? "bg-primary" : "bg-muted-foreground/40"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        enhancedFocus ? "translate-x-5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </li>
          </ul>
        </nav>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <Button
                variant="secondary"
                size="icon"
                className="size-11 md:hidden"
                aria-label="Open menu"
              />
            }
          >
            <Menu />
          </SheetTrigger>
          <SheetContent side="top" className="md:hidden">
            <SheetHeader>
              <SheetTitle>Menu</SheetTitle>
            </SheetHeader>
            <nav aria-label="Mobile" className="px-4 pb-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider opacity-60 mb-4">
                Menu
              </h3>
              <ul className="space-y-1">
                <li>
                  <Link
                    href="/"
                    className="flex min-h-11 items-center rounded-lg px-2 text-sm font-medium transition-colors hover:bg-muted hover:no-underline"
                    onClick={() => setOpen(false)}
                  >
                    Home
                  </Link>
                </li>
                <li>
                  <Link
                    href="/profile"
                    className="flex min-h-11 items-center rounded-lg px-2 text-sm font-medium transition-colors hover:bg-muted hover:no-underline"
                    onClick={() => setOpen(false)}
                  >
                    Profile
                  </Link>
                </li>
                <li>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none min-h-11 items-center justify-between rounded-lg px-2 text-sm font-medium hover:bg-muted">
                      <span>Accessibility Settings</span>
                      <span aria-hidden="true" className="transition-transform group-open:rotate-180">
                        ▾
                      </span>
                    </summary>

                    <div className="pl-2 pt-1">
                      {/* Dark mode toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={darkMode}
                        onClick={toggleDarkMode}
                        className="flex min-h-11 w-full items-center justify-between rounded-lg px-2 text-sm hover:bg-muted"
                      >
                        <span>Dark mode</span>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                            darkMode ? "bg-primary" : "bg-muted-foreground/40"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              darkMode ? "translate-x-5" : "translate-x-0.5"
                            }`}
                          />
                        </span>
                      </button>
                      {/* Dyslexic font toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={dyslexicFont}
                        onClick={toggleDyslexicFont}
                        className="flex min-h-11 w-full items-center justify-between rounded-lg px-2 text-sm hover:bg-muted"
                      >
                        <span>Use OpenDyslexic font</span>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                            dyslexicFont ? "bg-primary" : "bg-muted-foreground/40"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              dyslexicFont ? "translate-x-5" : "translate-x-0.5"
                            }`}
                          />
                        </span>
                      </button>
                      {/* Enhanced keyboard focus toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enhancedFocus}
                        onClick={toggleEnhancedFocus}
                        className="flex min-h-11 w-full items-center justify-between rounded-lg px-2 text-sm hover:bg-muted"
                      >
                        <span>Enhanced keyboard focus</span>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                            enhancedFocus ? "bg-primary" : "bg-muted-foreground/40"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              enhancedFocus ? "translate-x-5" : "translate-x-0.5"
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                  </details>
                </li>
              </ul>
              {!isLanding && (
                <>
                  <h3 className="text-xs font-semibold uppercase tracking-wider opacity-60 mt-6 mb-4">
                    Your Journey
                  </h3>
                  <JourneyStepList onStepClick={() => setOpen(false)} />
                </>
              )}
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
