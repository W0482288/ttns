"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  JOURNEY_STEPS,
  isPageUnlocked,
  type JourneyStepId,
} from "@/lib/journey";
import { markStepComplete, useJourneyProgress } from "@/lib/journey-progress";

// One nav entry per distinct journey page. JOURNEY_STEPS keeps "profile" and
// "skills" as separate ids that land on the same /profile route (the lock
// gates treat them separately), but back/forward should treat them as a
// single hop, like the sidebar's four labels do.
const NAV_PAGES = JOURNEY_STEPS.reduce<
  { ids: JourneyStepId[]; label: string; href: string; icon?: string }[]
>((pages, step) => {
  const last = pages[pages.length - 1];
  if (last && last.href === step.href) {
    last.ids.push(step.id);
  } else {
    pages.push({ ids: [step.id], label: step.label, href: step.href, icon: step.icon });
  }
  return pages;
}, []);

// The back/forward pair above each journey page's heading: the neighbouring
// journey pages, not the browser history. Back always goes one hop back;
// forward only reaches the next page when the journey unlocks it.
function StepNav({
  pageId,
  completed,
}: {
  pageId: JourneyStepId;
  completed: readonly JourneyStepId[];
}) {
  const index = NAV_PAGES.findIndex((page) => page.ids.includes(pageId));
  if (index === -1) return null;
  const prev = NAV_PAGES[index - 1];
  const next = NAV_PAGES[index + 1];
  const nextUnlocked = next !== undefined && isPageUnlocked(next.ids[0], completed);

  const linkClass =
    "inline-flex min-h-11 max-w-full items-center gap-1 rounded-full px-3 text-sm font-semibold text-foreground/70 underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-red dark:hover:text-[var(--dm-brand-yellow)]";
  const ghostClass = `${linkClass} cursor-not-allowed opacity-50 no-underline`;

  return (
    <nav aria-label="Journey pages" className="flex items-center justify-between gap-2">
      {prev ? (
        <Link href={prev.href} aria-label={`Back to ${prev.label}`} className={`${linkClass} min-w-0`}>
          <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">Back · {prev.label}</span>
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        nextUnlocked ? (
          <Link href={next.href} aria-label={`Forward to ${next.label}`} className={`${linkClass} min-w-0 text-right`}>
            <span className="truncate">Forward · {next.label}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        ) : (
          <span title="Finish the earlier journey steps to unlock this one." className={ghostClass}>
            <span className="truncate">Forward · {next.label}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
          </span>
        )
      ) : (
        <span />
      )}
    </nav>
  );
}

// The shared skeleton for wizard step pages: a locked notice until the
// earlier journey steps are complete (no redirect — a notice is unambiguous
// and needs no localStorage-before-render work), then the page content with a
// Continue action that marks this page done. The last step loops the journey
// back to /profile instead of another step. showContinue lets a page hide the
// Continue action until its own content is done (e.g. a form is submitted).
export function JourneyStepPage({
  pageId,
  nextHref,
  description,
  isLast,
  showContinue = true,
  contentClassName = "max-w-2xl",
  lockedMessage,
  children,
}: {
  pageId: JourneyStepId;
  nextHref: string;
  description: string;
  isLast?: boolean;
  showContinue?: boolean;
  // Replaces the locked notice's sentence, e.g. to say why the page locked
  // again. The "Continue with …" link stays.
  lockedMessage?: React.ReactNode;
  // Lets a page widen (or otherwise adjust) its content area without
  // changing the shared skeleton's default for every step.
  contentClassName?: string;
  children?: React.ReactNode;
}) {
  const { journey, hydrated } = useJourneyProgress();
  // The page title is the shared journey label, so a rename in journey.ts
  // updates the sidebar, the drawer, and this heading at once.
  const step = JOURNEY_STEPS.find((step) => step.id === pageId)!;
  const title = (
    <>
      {step.label}
      {step.icon && (
        <>
          {" "}
          <span aria-hidden="true">{step.icon}</span>
        </>
      )}
    </>
  );

  // Avoid flashing the locked notice while localStorage hydrates.
  if (!hydrated) return null;

  if (!isPageUnlocked(pageId, journey.completed)) {
    // Point the user at the first page they can still complete.
    const nextUp = JOURNEY_STEPS.find(
      (step) => !journey.completed.includes(step.id),
    );
    return (
      <div className={contentClassName}>
        <StepNav pageId={pageId} completed={journey.completed} />
        <h1 className="text-2xl font-bold">{title}</h1>
        <Card className="mt-4">
          <CardContent>
            <p>
              {lockedMessage ?? "Finish the earlier journey steps to unlock this one."}
            </p>
            {nextUp && (
              <Link
                href={nextUp.href}
                className="text-card-foreground underline underline-offset-4"
              >
                Continue with {nextUp.label}
              </Link>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className={`${contentClassName} space-y-6`}>
      <div className="space-y-2">
        <StepNav pageId={pageId} completed={journey.completed} />
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-sm text-foreground/70 mt-1">{description}</p>
      </div>
      {children}
      {showContinue && (
        <div>
          <Button
            nativeButton={false}
            render={<Link href={nextHref} />}
            onClick={() => markStepComplete(pageId)}
          >
            {isLast ? "Chart a new path" : "Continue"}
          </Button>
        </div>
      )}
    </div>
  );
}
