"use client";

import { useEffect, useRef, useState } from "react";

// "On this page": jump links to each section of The Next Step, under the
// page title. Sticky on desktop, below the site's 4rem sticky header. While
// it's sticky, the page's scroll-padding-top is set from its real height, so
// jump targets and keyboard focus land clear of the header and this bar
// (WCAG 2.4.11, focus not obscured). On smaller screens it isn't sticky and
// only the header needs clearing.
//
// The links read as the app's chips (the tinted pills used across the
// journey), and the section currently in view is marked with the same
// brand-yellow selection colour the scenario tiles use, so the bar matches
// the rest of the page instead of reading as a block of inline links.

export interface JumpLink {
  id: string;
  label: string;
}

const HEADER = 64; // the site header, h-16
const GAP = 16;

const PRINT_AND_FALLBACK = `
html:has(nav[data-on-this-page]) { scroll-padding-top: ${HEADER + GAP}px; }
@media print { nav[data-on-this-page] { display: none; } }
`;

// Floating, not a box: no border, just a soft lift with a blurred
// background, so it doesn't collide with the section cards it overlaps
// while sticky. The chips carry the visual weight.
const NAV_CLASS =
  "z-30 rounded-xl bg-background/90 px-3 py-1.5 shadow-lg backdrop-blur-sm lg:sticky lg:top-[4.5rem] dark:bg-[var(--dm-surface-grey)]/90";

// The two chip states get one class set each (not added together: two
// background utilities on one element resolve by stylesheet order, not by
// class order). Idle chip: a soft card-blue tint, deepening to the full
// card-blue with white text on hover, like the sidebar and buttons. The
// current section uses the app's selection colour, brand-yellow, as the
// scenario tiles do. Dark mode tints from the surface grey (black-on-grey
// fails here) and switches to the dark-mode yellow.
const chipClass = (isCurrent: boolean): string =>
  `inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold break-words transition-colors motion-reduce:transition-none focus-visible:outline-3 focus-visible:outline-offset-2 ${
    isCurrent
      ? "bg-brand-yellow text-black focus-visible:outline-black dark:bg-[var(--dm-brand-yellow)] dark:text-black dark:focus-visible:outline-black"
      : "bg-card-blue/10 text-foreground hover:bg-card-blue hover:text-white focus-visible:outline-brand-red dark:bg-white/10 dark:hover:bg-[var(--dm-brand-yellow)] dark:hover:text-black dark:focus-visible:outline-[var(--dm-brand-yellow)]"
  }`;

export function OnThisPage({ links }: { links: readonly JumpLink[] }) {
  const navRef = useRef<HTMLElement>(null);
  // The section the reader is looking at: null while nothing has been
  // passed and there are no links.
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const root = document.documentElement;
    const desktop = window.matchMedia("(min-width: 64rem)");
    const update = () => {
      root.style.scrollPaddingTop = desktop.matches
        ? `${Math.ceil(nav.getBoundingClientRect().height) + HEADER + GAP * 1.5}px`
        : "";
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    desktop.addEventListener("change", update);
    return () => {
      observer.disconnect();
      desktop.removeEventListener("change", update);
      root.style.scrollPaddingTop = "";
    };
  }, []);

  // Marks the section the reader is looking at: the topmost one whose top
  // has passed a narrow band around 25% of the viewport (so the highlight
  // switches as the section's heading passes the bar). Before the first
  // section reaches the band, the reader is visually in it, so the first
  // section is highlighted.
  useEffect(() => {
    const sections = links
      .map((link) => document.getElementById(link.id))
      .filter((section): section is HTMLElement => section !== null);
    if (sections.length === 0) return;
    const sectionObserver = new IntersectionObserver(() => {
      const bandBottom = window.innerHeight * 0.3;
      let topPassed: string | null = null;
      // Sections arrive in the links' (page) order.
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= bandBottom) topPassed = section.id;
        else break;
      }
      setCurrent(topPassed ?? sections[0]?.id ?? null);
    }, { rootMargin: "-25% 0px -70% 0px" });
    for (const section of sections) sectionObserver.observe(section);
    return () => sectionObserver.disconnect();
    // The effect only uses `links`, which is the dep: it re-runs when the
    // link set changes, e.g. when a section appears or disappears with the
    // data (the "Other picks" card).
  }, [links]);

  if (links.length === 0) return null;
  return (
    <nav
      ref={navRef}
      aria-label="On this page"
      data-on-this-page=""
      className={NAV_CLASS}
    >
      <style>{PRINT_AND_FALLBACK}</style>
      <ul className="flex flex-wrap gap-1.5 gap-x-1.5">
        {links.map((link) => (
          <li key={link.id}>
            <a
              href={`#${link.id}`}
              aria-current={current === link.id ? "true" : undefined}
              className={chipClass(current === link.id)}
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
