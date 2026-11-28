"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  JOURNEY_STEPS,
  isPageUnlocked,
  type JourneyStepId,
} from "@/lib/journey";
import { markStepComplete, useJourneyProgress } from "@/lib/journey-progress";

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
      <div>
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
