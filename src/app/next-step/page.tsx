"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Check, Minus } from "lucide-react";

import { JourneyStepPage } from "@/components/journey-step-page";
import { NextStepRecommendations } from "@/components/next-steps/NextStepRecommendations";
import NextStepsList from "@/components/next-steps/NextStepsList";
import { isCareerCoveredByRecords } from "@/lib/next-steps";
import { formatCurrency } from "@/components/look-forward/wage-projection-card";
import { Button } from "@/components/ui/button";
import {
  buildPlanDocument,
  buildPrintPlan,
  getCareerSummary,
  getPathSummary,
  markSkillsForCareer,
  planAsText,
  planSkills,
  rankNextMoves,
  recommendedSkill,
  skillGapsFor,
  splitPicks,
  type CareerSummary,
  type CareerWages,
  type OutlookRecord,
  type PathSummary,
  type TrendItem,
  type WageFigure,
} from "@/lib/career-summary";
import { ensureGuestJourneyId, markStepComplete, useJourneyProgress } from "@/lib/journey-progress";
import { buildStepsRequest } from "@/lib/profile-adapter";
import { findCareerById } from "@/lib/projection-logic";
import type { CareerMatch } from "@/types/careers";
import type { NextStep } from "@/types/outcomes";

import { FinishCard } from "@/components/next-step/finish-card";
import { CountUp, useParallax } from "@/components/next-step/motion";
import { OnThisPage } from "@/components/next-step/on-this-page";
import { PrintablePlan } from "@/components/next-step/printable-plan";
import { PathAtAGlance } from "@/components/next-step/path-at-a-glance";
import { WageGrowthChart } from "@/components/next-step/wage-growth-chart";
import {
  CARD,
  EYEBROW,
  H2,
  H3,
  MEASURE,
  PAGE_STACK,
  TILE,
} from "@/components/next-step/scale";

import { getNovaScotiaOutlooks } from "./actions";

// When the API's request itself fails but a retry might have a chance to
// work (network, a busy server).
const TRANSIENT_ERROR = "Please try again later or return to your career matches.";

// How long to wait for POST /api/steps before giving up; a hung connection
// would otherwise keep the loading state up forever.
const REQUEST_TIMEOUT_MS = 15_000;

// The 400 body's error string (src/lib/next-steps-validation.ts), or
// undefined when the body isn't JSON or carries no message.
async function errorDetail(response: Response): Promise<string | undefined> {
  try {
    const body = await response.json();
    return typeof body.error === "string" && body.error.trim() ? body.error : undefined;
  } catch {
    return undefined;
  }
}

// Journey step 4 (Team 5). Wraps up the journey: a banner with the path
// chosen on Updated Pathways (or the #1 Top-3 pick) and quick facts, then
// cards for its wages, Nova Scotia outlook and skills, Team 6's recommended
// next steps for it, the skills being learned, the other Top 3 picks, and a
// fresh start. The page's own "Start a new journey" replaces
// JourneyStepPage's Continue.
export default function NextStepPage() {
  const { journey } = useJourneyProgress();
  return (
    <JourneyStepPage
      pageId="next-step"
      nextHref="/profile"
      showContinue={false}
      description="Your top career picks up close: what they pay, where they're headed in Nova Scotia, and the skills that get you there."
      contentClassName="max-w-4xl"
      // Locked again because a skills change cleared the picks: say so.
      lockedMessage={
        journey.picksCleared
          ? "Your skills changed, so your earlier career picks and plan were cleared. Pick your Top 3 again to see your next step."
          : undefined
      }
    >
      <NextStepSummary />
    </JourneyStepPage>
  );
}

// Links on the page background and the light cards; brand yellow in dark
// mode, where the global link blue is too dark on grey.
const pageLinkClass =
  "inline-flex min-h-11 items-center underline underline-offset-4 break-words focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-red dark:text-[var(--dm-brand-yellow)] dark:focus-visible:outline-[var(--dm-brand-yellow)]";

// The light cards below the banner (Team 5's shared scale).
const cardClass = CARD;

// Skill chips inside the cards: soft-tinted pills (the same inner-tile rule
// as TILE), not bordered pills — a border inside a card's border collides.
const chipClass =
  "max-w-full rounded-full bg-foreground/5 px-3 py-1.5 text-sm break-words dark:bg-white/5";

// outline-solid: the Button's outline-none sets Tailwind's outline style to
// none, which would leave outline-3 with no visible ring.
const buttonClass =
  "min-h-11 cursor-pointer px-5 text-base focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-red dark:focus-visible:outline-[var(--dm-brand-yellow)]";

// Up to three tiles a row, as many as fit at 12rem each. Follows the content
// width, not the viewport, so the sidebar never squeezes a wage mid-word;
// one column at 320px.
const fitGridClass =
  "grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3";

// The page's sections, as anchors for "On this page".
const SECTIONS = {
  path: { id: "your-path", label: "Your path" },
  glance: { id: "path-at-a-glance", label: "At a glance" },
  pays: { id: "what-it-pays", label: "What it pays" },
  outlook: { id: "outlook", label: "Outlook" },
  skills: { id: "your-skills", label: "Skills" },
  working: { id: "skills-in-progress", label: "Working on" },
  moves: { id: "next-moves", label: "Next moves" },
  api: { id: "recommended-steps", label: "Recommended next steps" },
  others: { id: "other-picks", label: "Other picks" },
  finish: { id: "finish", label: "Save or start again" },
} as const;

// "Skills this career lists that you didn't select" shows this many before
// "Show all".
const SKILLS_SHOWN = 5;

type OutlookStatus = "loading" | "ready" | "error";

function NextStepSummary() {
  const { journey } = useJourneyProgress();
  // Only picks in the matches Current Pathways last saved: one made under
  // earlier skills mustn't stand in as the user's #1.
  const { current: codes, stale } = splitPicks(
    journey.topCareerCodes,
    journey.savedMatches,
  );
  // The page leads with the path chosen on /updated-pathways (the career
  // whose wage was showing, under the selected change), or with the career
  // the user clicked to view wages there even without picking a change, or
  // without either, the #1 Top 3 pick. getPathSummary is undefined for a
  // career that isn't in the saved matches, so a stale choice falls back
  // the same way.
  const path = getPathSummary(
    journey.lookForward,
    journey.savedMatches,
    journey.savedSkills,
  );
  // The standalone clicked career, when it's in the saved matches (a stale
  // one — e.g. survived by an older journey — doesn't lead).
  const wageCareerCode =
    journey.lookForwardCareer &&
    journey.savedMatches?.some((match) => match.code === journey.lookForwardCareer)
      ? journey.lookForwardCareer
      : undefined;
  const leadCode = path ? journey.lookForward?.careerCode : wageCareerCode ?? codes[0];
  const codesKey = [...new Set([leadCode, ...codes].filter(Boolean))].join(",");
  const firstName = journey.profile?.personal?.firstName?.trim();

  // Outlook records for the current picks; a stale key means still loading.
  const [outlooks, setOutlooks] = useState<{
    key: string;
    status: Exclude<OutlookStatus, "loading">;
    records: OutlookRecord[];
  }>();
  useEffect(() => {
    if (!codesKey) return;
    let current = true;
    getNovaScotiaOutlooks(codesKey.split(","))
      .then((records) => {
        if (current) setOutlooks({ key: codesKey, status: "ready", records });
      })
      .catch(() => {
        if (current) setOutlooks({ key: codesKey, status: "error", records: [] });
      });
    return () => {
      current = false;
    };
  }, [codesKey]);
  const outlookStatus: OutlookStatus =
    outlooks?.key === codesKey ? outlooks.status : "loading";
  const records = outlooks?.key === codesKey ? outlooks.records : [];

  // A greeting, not a status message, so it renders as plain text.
  const intro = `Here's your path${firstName ? `, ${firstName}` : ""}.`;

  const top = leadCode
    ? getCareerSummary(leadCode, journey.savedMatches, records)
    : undefined;
  // The Top 3 picks other than the lead, numbered as they were picked —
  // by their original position in topCareerCodes, not the surviving list's
  // index, so a stale middle pick doesn't renumber the ones after it.
  const pickNumbers = new Map(
    (journey.topCareerCodes ?? []).map((code, index) => [code, index + 1]),
  );
  const others = codes.flatMap((code) => {
    if (code === top?.code) return [];
    const summary = getCareerSummary(code, journey.savedMatches, records);
    const pickNumber = pickNumbers.get(code);
    return summary && pickNumber ? [{ summary, pickNumber }] : [];
  });

  const plan = path ? journey.lookForward?.scenario : undefined;
  const degree = journey.profile?.education?.degree;

  // Reaching the page with a summary finishes the step: the page has no
  // JourneyStepPage Continue to mark it (the "Save my plan" card replaces
  // it), so completion isn't left permanently undone. Idempotent; keyed on
  // the code, not the state objects, so re-renders don't write again.
  const topCode = top?.code;
  useEffect(() => {
    if (topCode) markStepComplete("next-step");
  }, [topCode]);

  // Team 6's recommendations: the #1 Top 3 pick's request to /api/steps. The
  // guest ID is made first, so the request isn't null on the first pass;
  // buildStepsRequest keeps the skill picks and the projections out of it.
  const [skillsComplete, setSkillsComplete] = useState(false);
  useEffect(() => {
    if (journey.profile && !journey.guestId) ensureGuestJourneyId();
  }, [journey.profile, journey.guestId]);
  const request = buildStepsRequest({
    guestId: journey.guestId,
    selectedCareerCode: journey.selectedCareerCode,
    savedMatches: journey.savedMatches,
    savedSkills: journey.savedSkills,
    profile: journey.profile,
    skillsComplete,
  });
  // A primitive key prevents unrelated renders from repeating the request.
  const requestKey = request ? JSON.stringify(request) : null;
  // The request's career: always the #1 Top 3 pick, not the plan path.
  const apiTitle = findCareerById(journey.selectedCareerCode ?? "")?.title
    ?? (journey.selectedCareerCode ? `NOC ${journey.selectedCareerCode}` : "");
  // The API only has specific steps for careers its records describe; for
  // any other pick it can only answer the generic-guidance empty result, so
  // the whole section (checkbox included) is left out.
  const apiCareerCovered = isCareerCoveredByRecords(journey.selectedCareerCode ?? "");
  // With the confirmation on, an empty result means the pick's required
  // skills are all covered by the user's picks — the honest reading of
  // {"steps":[]}, not a failure. Saying so up front stops the list from
  // looking broken when it trades the conservative generic steps for the
  // empty state's labeled general guidance.
  const stepsCompleteDescription = skillsComplete
    ? "From Team 6's records for your #1 pick, now checked against every skill you confirmed you have. If the list comes back empty, that's why: your confirmed skills already cover what this career lists, so what's left is the labeled general guidance below. Uncheck the box to go back to the conservative suggestions."
    : "From Team 6's recommendation records for your #1 pick (NOC " +
      journey.selectedCareerCode +
      "), based on the match it holds today.";
  const [stepsResult, setStepsResult] = useState<{
    key: string;
    steps: NextStep[];
    error?: string;
  }>();
  useEffect(() => {
    if (!requestKey) return;
    const key = requestKey;
    const controller = new AbortController();
    // The timeout aborts through the same controller; the flag lets the
    // catch tell it from the cleanup's abort (page left, request re-run).
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    async function load() {
      let error: string | undefined;
      try {
        const response = await fetch("/api/steps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: key,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!response.ok) {
          // A 400 names the problem (e.g. "profile.name is too long."), which
          // a retry can't fix, so it isn't shown as a transient failure.
          // 500s may be transient, so they keep the generic wording.
          const detail = response.status === 400 ? await errorDetail(response) : undefined;
          error = detail ?? TRANSIENT_ERROR;
        } else {
          const data: { steps?: unknown } = await response.json();
          if (!Array.isArray(data.steps)) throw new Error("Invalid response");
          if (!controller.signal.aborted)
            setStepsResult({ key, steps: data.steps as NextStep[] });
          return;
        }
      } catch {
        if (controller.signal.aborted) {
          if (!timedOut) return; // the cleanup aborted it; nobody is listening
        }
        error = TRANSIENT_ERROR;
      }
      setStepsResult({ key, steps: [], error });
    }

    void load();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey]);
  const moves = top
    ? rankNextMoves({
        careerCode: top.code,
        savedMatches: journey.savedMatches,
        userSkills: journey.savedSkills,
        plan,
        degree,
        outlook: top.outlook,
        jobBankUrl: top.jobBankUrl,
      })
    : [];
  const hasMoves = moves.length > 0;

  // "My career plan", for print and "Copy plan as text".
  const fullName = [journey.profile?.personal?.firstName, journey.profile?.personal?.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  const planInput = top
    ? {
        name: fullName,
        date: new Date(),
        summary: top,
        path,
        gaps: skillGapsFor(top.code, journey.savedMatches, planSkills(path?.scenario)).skills.map(
          (gap) => gap.skill,
        ),
        moves,
        updatedPathwaysUrl:
          typeof window === "undefined" ? undefined : `${window.location.origin}/updated-pathways`,
      }
    : undefined;
  // The text for "Copy plan as text", and the one-page sheet "Save my plan" prints.
  const planDoc = planInput ? buildPlanDocument(planInput) : undefined;
  const printPlan = planInput
    ? buildPrintPlan({ ...planInput, savedMatches: journey.savedMatches, userSkills: journey.savedSkills })
    : undefined;
  // The finish card's two lines: where the plan leads, and the first move.
  const firstMove = moves.find((move) => move.kind !== "plan");
  const finishSummary: [string, string] | undefined = top
    ? [
        path
          ? path.scoreToday === path.scoreAfter
            ? `${careerName(top)}: your plan keeps your match at ${path.scoreToday}.`
            : `${careerName(top)}: your plan takes your match from ${path.scoreToday} to ${path.scoreAfter}.`
          : `${careerName(top)}: your match is ${top.score ?? "not saved"} out of 100.`,
        firstMove ? `Your next move: ${firstMove.title}.` : "Your next move: try a change on Updated Pathways.",
      ]
    : undefined;
  // Only the sections that are on the page.
  const jumpLinks = top
    ? [
        SECTIONS.path,
        ...(path ? [SECTIONS.glance] : []),
        SECTIONS.pays,
        SECTIONS.outlook,
        SECTIONS.skills,
        SECTIONS.working,
        ...(hasMoves ? [SECTIONS.moves] : []),
        // The API section only exists for careers the recommendation records
        // cover, like the section itself below.
        ...(apiCareerCovered ? [SECTIONS.api] : []),
        ...(others.length > 0 ? [SECTIONS.others] : []),
        SECTIONS.finish,
      ]
    : [];

  return (
    <div className={`${PAGE_STACK} ${MEASURE}`}>
      <OnThisPage links={jumpLinks} />
      {stale.length > 0 && <StalePicks codes={stale} />}
      {top ? (
        <>
          <div id={SECTIONS.path.id} className="space-y-2">
            <Banner
              intro={intro}
              summary={top}
              path={path}
              chosenOutsideChange={!path && Boolean(wageCareerCode)}
              outlookStatus={outlookStatus}
            />
            {/* The footer credits Unsplash "unless stated otherwise", so the
                banner's source is stated here. Full foreground colour, not
                muted, so it stays readable. */}
            <p className="text-sm text-foreground">{BANNER_IMAGE.credit}.</p>
          </div>
          {path && <PathAtAGlance id={SECTIONS.glance.id} summary={top} path={path} />}
          <WagesCard summary={top} />
          <OutlookCard summary={top} status={outlookStatus} />
          <CareerSkillsCard
            summary={top}
            savedMatches={journey.savedMatches}
            plan={planSkills(path?.scenario)}
          />
          <SkillsInProgress
            skills={journey.newSkills}
            summary={top}
            recommended={recommendedSkill(path?.scenario)}
          />
          {/* "Your next moves" (built on Joshua's #51 card design) for the
              same career the page leads with, so the cards always match the
              banner. After both skills cards, so those sit together. The
              plan is passed only when the page leads with the plan's career. */}
          <NextStepRecommendations
            id={SECTIONS.moves.id}
            summary={top}
            savedMatches={journey.savedMatches}
            savedSkills={journey.savedSkills}
            plan={plan}
            degree={degree}
            className={cardClass}
          />
          {/* Team 6's recommendations from POST /api/steps: the #1 Top 3
              pick's saved match and the profile, rendered with Team 6's
              loading, error and empty states. The checkbox keeps the skills
              the confirmation hasn't verified out of the request, so Team 6
              treats them as unknown (they only enter the ranking once
              confirmed). The section and the checkbox stay up as long as the
              page does — the request assembles in the background, and while
              it does, the list says so in NextStepsList's loading state:
              hiding either made them flash off and on as the state churned.
              Below Your next moves: these are the pick's dataset-backed
              steps; the moves above are ranked projections. */}
          {apiCareerCovered && (
          <div id={SECTIONS.api.id} className="space-y-3">
            <label className="flex items-start gap-3 rounded-lg border bg-background p-4 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={skillsComplete}
                onChange={(event) => setSkillsComplete(event.target.checked)}
              />
              <span>
                My selected skills include all the skills I have from the
                available list. Use them to suggest skills to develop.
                Without this confirmation, missing skills are treated as
                unknown.
              </span>
            </label>
            {request ? (
              <NextStepsList
                steps={stepsResult?.key === requestKey ? stepsResult.steps : []}
                isLoading={!requestKey || !stepsResult || stepsResult.key !== requestKey}
                error={
                  requestKey && stepsResult?.key === requestKey
                    ? (stepsResult.error ?? null)
                    : null
                }
                title={`Recommended next steps for ${apiTitle}`}
                description={stepsCompleteDescription}
              />
            ) : (
              <p className="text-sm text-foreground/70">
                Preparing your recommendations. They appear here when ready;
                if this doesn&apos;t finish, try reloading the page.
              </p>
            )}
          </div>
          )}

          {others.length > 0 && <OtherPicks picks={others} outlookStatus={outlookStatus} />}
        </>
      ) : (
        <NoPicks />
      )}

      <FinishCard
        id={SECTIONS.finish.id}
        summary={finishSummary}
        planText={planDoc ? planAsText(planDoc) : undefined}
      />
      {printPlan && <PrintablePlan plan={printPlan} />}
    </div>
  );
}

function careerName(summary: CareerSummary): string {
  return summary.title ?? `Career ${summary.code}`;
}

function formatHourly(value: number): string {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

// "2025-11-21" -> "November 21, 2025". Read as UTC so it never slips a day.
function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? isoDate
    : new Intl.DateTimeFormat("en-CA", { dateStyle: "long", timeZone: "UTC" }).format(date);
}

// A light card with an h2, for each part of the summary.
function SectionCard({
  title,
  id,
  children,
}: {
  title: string;
  // The section's anchor for "On this page".
  id?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section id={id} aria-labelledby={headingId} className={cardClass}>
      <h2 id={headingId} className={H2}>
        {title}
      </h2>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Banner: the #1 pick at a glance
// ---------------------------------------------------------------------------

// Banner artwork generated with Leonardo.ai: a coastal trail to a lighthouse
// at sunrise. Decorative, so alt="". The lighthouse sits at about 26% from
// the left, so the image is anchored left and the text goes over the sky.
const BANNER_IMAGE = {
  src: "/next_step_image.webp",
  width: 1376,
  height: 768,
  credit: "Banner artwork generated with Leonardo.ai",
};

function Banner({
  intro,
  summary,
  path,
  chosenOutsideChange,
  outlookStatus,
}: {
  intro: string;
  summary: CareerSummary;
  // The change chosen on /updated-pathways; without one, the #1 pick.
  path?: PathSummary;
  // True when the page leads (without a change) with the career the user
  // clicked on /updated-pathways, so the label doesn't call it "#1 pick".
  chosenOutsideChange?: boolean;
  // Loading and errors are said, not shown as "Not published", which the
  // outlook may still have (see the outlook card).
  outlookStatus: OutlookStatus;
}) {
  const headingId = useId();
  const name = careerName(summary);
  const typical = summary.wages?.typical;
  const { frameRef, imageRef } = useParallax<HTMLElement, HTMLImageElement>();
  return (
    <section
      ref={frameRef}
      aria-labelledby={headingId}
      className="relative isolate overflow-hidden rounded-2xl bg-card-blue px-5 py-8 text-white sm:px-8 sm:py-10"
    >
      {/* 20% taller than the banner, so the slow parallax (motion allowed
          only) never shows an edge. */}
      <Image
        ref={imageRef}
        src={BANNER_IMAGE.src}
        width={BANNER_IMAGE.width}
        height={BANNER_IMAGE.height}
        sizes="(min-width: 1024px) 896px, 100vw"
        // Unoptimized on purpose: the optimizer's /_next/image pipeline
        // needs sharp at runtime, which worked locally but failed on the
        // renderer (Render). This banner is decorative — the browser gets
        // the 79 KB raw webp instead, the same static response every host
        // serves from public/ without any image tooling.
        unoptimized
        // Eager: it's the page's Largest Contentful Paint, and Next warns
        // (the dev overlay's "1 Issue") when that image is lazy.
        loading="eager"
        alt=""
        className="absolute inset-x-0 -top-[10%] -z-20 h-[120%] w-full object-cover object-[20%_50%] will-change-transform"
      />
      {/* Brand blue over the text, deepening to brand red over the
          lighthouse. Below sm the text spans the banner, so blue then red
          cover it top to bottom at 85%. From sm the text sits in the right
          60%, and the blue holds at 85% across the right 65%, so every line
          of text is on it; the lighthouse side fades to a brand-red tint.
          Measured on the real pixels under every line of text (text hidden,
          banner captured): worst 5.42:1 at 1280px, 5.75 at 1024, 5.86 at
          768, 6.43 at 360, with and without the parallax and at different
          scroll positions. The old 80% blue gave 4.8:1. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-linear-to-b from-card-blue/85 to-brand-red/85 sm:bg-linear-to-l sm:from-card-blue/85 sm:from-65% sm:via-card-blue/55 sm:via-85% sm:to-brand-red/50"
      />
      <div
        aria-hidden="true"
        className="absolute inset-y-0 right-0 w-3 bg-brand-yellow sm:w-4"
      />

      <div className="space-y-5 pr-4 sm:ml-auto sm:w-3/5">
        <p className="text-xl font-bold break-words sm:text-2xl">{intro}</p>
        <div className="space-y-1">
          <h2 id={headingId} className={EYEBROW}>
            {(path || chosenOutsideChange) ? "Your chosen path" : "Your #1 pick"}
          </h2>
          <h3 className="text-3xl font-bold text-balance break-words sm:text-4xl">
            {name}
          </h3>
          <p>NOC {summary.code}</p>
        </div>

        <dl className={fitGridClass}>
          <StatChip term="Match score">
            {path && path.scoreToday === path.scoreAfter ? (
              // "79.2, no change from this plan" rather than "79.2 → 79.2".
              <>
                {path.scoreToday}
                <span className="sr-only">,</span>
                <span className="block text-sm font-normal">no change from this plan</span>
              </>
            ) : path ? (
              // Reads in order as "82.9 today → 89.7 after this plan"; the
              // arrow is decorative, the words carry the change.
              <>
                {path.scoreToday} <span className="text-base font-normal">today</span>{" "}
                <span aria-hidden="true">→</span>{" "}
                <CountUp to={path.scoreAfter} from={Number.parseFloat(path.scoreToday)} />{" "}
                <span className="block text-sm font-normal">after this plan</span>
              </>
            ) : summary.score !== undefined ? (
              <>
                <CountUp to={summary.score} />
                <span className="block text-sm font-normal">out of 100</span>
              </>
            ) : (
              "Not saved"
            )}
          </StatChip>
          <StatChip term="Typical wage">
            {typical ? (
              <>
                {formatCurrency(typical.yearly)}
                <span className="text-base font-normal">/yr</span>
              </>
            ) : (
              "Not published"
            )}
          </StatChip>
          {/* The climb from starting pay, not the bare "after N years"
              figure: at 5 years that equals Typical by rule, so it would
              only repeat the tile beside it. */}
          {path?.afterYears && path.years !== undefined && (
            <StatChip
              term={`Starting out, then after ${path.years} ${path.years === 1 ? "year" : "years"}`}
            >
              {summary.wages?.startingOut ? (
                // "$31,571 to $39,870 a year": each amount stays whole; the
                // line may break around "to".
                <>
                  <span className="whitespace-nowrap">
                    {formatCurrency(summary.wages.startingOut.yearly)}
                  </span>{" "}
                  <span className="text-base font-normal">to</span>{" "}
                  <span className="whitespace-nowrap">
                    {formatCurrency(path.afterYears.yearly)}
                  </span>
                </>
              ) : (
                formatCurrency(path.afterYears.yearly)
              )}{" "}
              <span className="block text-sm font-normal">a year (rough guide)</span>
            </StatChip>
          )}
          <StatChip term="Nova Scotia outlook">
            {outlookStatus === "loading"
              ? "Loading..."
              : outlookStatus === "error"
                ? "Couldn't load"
                : (summary.outlook ?? "Not published")}
          </StatChip>
        </dl>

        {summary.jobBankUrl && (
          <p>
            <a
              href={summary.jobBankUrl}
              className="inline-flex min-h-11 items-center font-bold text-white underline underline-offset-4 break-words focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              See Nova Scotia job postings for {name} on Job Bank
            </a>
          </p>
        )}
      </div>
    </section>
  );
}

function StatChip({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border-2 border-brand-yellow bg-card-blue/60 px-4 py-3">
      {/* Sentence case, like the Next Step and Look Forward tiles. */}
      <dt className="text-sm font-bold break-words">{term}</dt>
      <dd className="min-w-0 text-2xl font-bold break-words">{children}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// What it pays
// ---------------------------------------------------------------------------

function WagesCard({ summary }: { summary: CareerSummary }) {
  return (
    <SectionCard title="What it pays" id={SECTIONS.pays.id}>
      <WageTiles wages={summary.wages} />
      <WageGrowthChart careerCode={summary.code} />
    </SectionCard>
  );
}

function WageTiles({ wages }: { wages: CareerWages | undefined }) {
  if (!wages) return <p>Job Bank doesn&apos;t publish wages for this career.</p>;

  const tiles: { term: string; figure: WageFigure | undefined }[] = [
    { term: "Starting out", figure: wages.startingOut },
    { term: "Typical (median)", figure: wages.typical },
    { term: "Top earners", figure: wages.topEarners },
  ];

  return (
    <>
      <dl className={fitGridClass}>
        {tiles.map(({ term, figure }) => (
          <div
            key={term}
            className={TILE}
          >
            <dt className="text-sm font-bold break-words">{term}</dt>
            <dd className="flex min-w-0 flex-col gap-1 break-words">
              {figure ? (
                <>
                  {/* Read and copied as "…/yr, …/hour", not run together. */}
                  <span className="text-xl font-bold">
                    {formatCurrency(figure.yearly)}/yr<span className="sr-only">,</span>
                  </span>{" "}
                  <span className="text-sm">
                    {wages.isAnnual ? "about " : ""}
                    {formatHourly(figure.hourly)}/hour
                  </span>
                </>
              ) : (
                <span>Not published</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm">
        Job Bank wages{wages.referencePeriod ? `, ${wages.referencePeriod}` : ""}.
        Starting out and top earners are Job Bank&apos;s lowest and highest 10%.
        {wages.isAnnual && " Hourly figures are the yearly wage over a 37.5-hour week."}
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Outlook in Nova Scotia
// ---------------------------------------------------------------------------

const UNDETERMINED = "Undetermined";

// Badge colours from globals.css; the word is always shown, so colour is
// never the only cue.
function badgeClass(outlook: string): string {
  switch (outlook) {
    case "Very good":
    case "Good":
      return "border-card-blue bg-card-blue text-white";
    case "Moderate":
      return "border-brand-orange bg-brand-yellow text-black dark:bg-[var(--dm-brand-yellow)]";
    case "Limited":
    case "Very limited":
      return "border-brand-red bg-brand-red text-white dark:bg-[var(--dm-brand-red)]";
    default:
      return "border-foreground/50 bg-background text-foreground dark:bg-[var(--dm-card-grey)]";
  }
}

function OutlookBadge({ outlook }: { outlook: string }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="font-bold">Job Bank outlook:</span>{" "}
      <span className={`rounded-full border-2 px-4 py-1 text-lg font-bold ${badgeClass(outlook)}`}>
        {outlook}
      </span>
    </p>
  );
}

function OutlookCard({
  summary,
  status,
}: {
  summary: CareerSummary;
  status: OutlookStatus;
}) {
  const { outlook } = summary;
  return (
    <SectionCard title="Outlook in Nova Scotia" id={SECTIONS.outlook.id}>
      {outlook ? (
        <OutlookBadge outlook={outlook} />
      ) : (
        <p>
          {status === "loading"
            ? "Loading the outlook ..."
            : status === "error"
              ? "We couldn't load the outlook just now. Try reloading the page."
              : "Job Bank hasn't published an outlook for this career in Nova Scotia."}
        </p>
      )}

      {outlook === UNDETERMINED ? (
        <p>
          Job Bank hasn&apos;t rated this career in Nova Scotia — too few
          people work in it to measure.
        </p>
      ) : (
        <>
          {summary.outlookReleaseDate && outlook && (
            <p className="text-sm">Published {formatDate(summary.outlookReleaseDate)}.</p>
          )}
          {status === "loading" && outlook && <p>Loading employment trends ...</p>}
          {status === "error" && outlook !== undefined && (
            <p>We couldn&apos;t load the employment trends just now. Try reloading the page.</p>
          )}
          {summary.trends && (
            <details className="rounded-lg bg-foreground/5 dark:bg-white/5">
              <summary className="flex min-h-11 cursor-pointer items-center px-4 font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-red dark:focus-visible:outline-[var(--dm-brand-yellow)]">
                Employment trends from Job Bank
              </summary>
              <div className="space-y-3 px-4 pb-4">
                {summary.trends.map((block, index) =>
                  block.kind === "paragraph" ? (
                    <p key={index}>{block.text}</p>
                  ) : (
                    <TrendList key={index} items={block.items} />
                  ),
                )}
              </div>
            </details>
          )}
        </>
      )}
    </SectionCard>
  );
}

function TrendList({ items }: { items: TrendItem[] }) {
  return (
    <ul className="list-disc space-y-1 pl-6">
      {items.map((item, index) => (
        <li key={index} className="break-words">
          {item.text}
          {item.items.length > 0 && (
            <div className="mt-1">
              <TrendList items={item.items} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Your skills and this career
// ---------------------------------------------------------------------------

function CareerSkillsCard({
  summary,
  savedMatches,
  plan,
}: {
  summary: CareerSummary;
  savedMatches: CareerMatch[] | undefined;
  // Skills the chosen path already learns, left out of the unselected list.
  plan: string[];
}) {
  const [showAll, setShowAll] = useState(false);
  const listId = useId();

  if (!summary.matchedSkills && !summary.skillsToDevelop) {
    return (
      <SectionCard title="Your skills and this career" id={SECTIONS.skills.id}>
        <p>
          Skill details for this career weren&apos;t saved. Run Current
          Pathways again to see them.
        </p>
      </SectionCard>
    );
  }

  const matched = summary.matchedSkills ?? [];
  const gaps = skillGapsFor(summary.code, savedMatches, plan);
  const toDevelop = gaps.skills;
  const shown = showAll ? toDevelop : toDevelop.slice(0, SKILLS_SHOWN);
  const inPlan = plan.filter((skill) => summary.skillsToDevelop?.includes(skill));
  // The count every skill shares, when they all share one.
  const sharedCount = gaps.countsVary ? 0 : (toDevelop[0]?.alsoNeededBy ?? 0);

  return (
    <SectionCard title="Your skills and this career" id={SECTIONS.skills.id}>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <h3 className={H3}>Skills you selected that it uses</h3>
          {matched.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {matched.map((skill) => (
                <li key={skill} className={chipClass}>
                  {skill}
                </li>
              ))}
            </ul>
          ) : (
            <p>None of the skills you selected.</p>
          )}
        </div>

        <div className="min-w-0 space-y-2">
          <h3 className={H3}>
            Skills this career lists that you didn&apos;t select
          </h3>
          {/* We only know the skills the user picked, not every skill they
              have, so none of this is stated as a gap. */}
          {toDevelop.length > 0 && (
            <p className="text-sm">
              {[
                "You may already have some of these; we only know the skills you selected.",
                gaps.countsVary && "The ones your other matches also list come first.",
                // The same count on every row: said once here instead.
                !gaps.countsVary &&
                  sharedCount > 0 &&
                  `Each of these is also listed by ${sharedCount} of your other matches.`,
                inPlan.length > 0 && `Not counting ${inPlan.join(", ")}: already in your plan.`,
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          )}
          {toDevelop.length > 0 ? (
            <>
              <ul id={listId} className="space-y-2">
                {shown.map(({ skill, alsoNeededBy }) => (
                  <li
                    key={skill}
                    // Inner tile: soft tint, not a border — like the other
                    // in-card rows, so the card reads as one box.
                    className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 rounded-lg bg-foreground/5 px-3 py-2 dark:bg-white/5"
                  >
                    {/* Reads and copies as "Decision Making, also listed by
                        7 …": the comma is hidden on screen, where the row's
                        layout already separates the two. */}
                    <span className="min-w-0 font-bold break-words">
                      {skill}
                      {gaps.countsVary && alsoNeededBy > 0 && <span className="sr-only">,</span>}
                    </span>{" "}
                    {/* Only when it differs between skills; the same count on
                        every row says nothing. */}
                    {gaps.countsVary && alsoNeededBy > 0 && (
                      <span className="text-sm">
                        also listed by {alsoNeededBy} of your other matches
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {toDevelop.length > SKILLS_SHOWN && (
                <Button
                  variant="secondary"
                  aria-expanded={showAll}
                  aria-controls={listId}
                  className={buttonClass}
                  onClick={() => setShowAll((open) => !open)}
                >
                  {showAll ? "Show fewer" : `Show all ${toDevelop.length}`}
                </Button>
              )}
            </>
          ) : (
            <p>
              {inPlan.length > 0
                ? "None left: your plan covers the rest."
                : "None. You selected every skill it lists."}
            </p>
          )}
        </div>
      </div>
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Skills the user picked on /updated-pathways
// ---------------------------------------------------------------------------

function SkillsInProgress({
  skills,
  summary,
  recommended,
}: {
  skills: string[] | undefined;
  summary: CareerSummary;
  // The plan's recommended skill, listed when the user picked none, so this
  // card never says "no skills" while the plan says "Learn <skill>".
  recommended?: string;
}) {
  const ownPicks = markSkillsForCareer(skills, summary);
  const marked =
    ownPicks.length > 0 || !recommended
      ? ownPicks.map((pick) => ({ ...pick, recommended: false }))
      : markSkillsForCareer([recommended], summary).map((pick) => ({
          ...pick,
          recommended: true,
        }));
  return (
    <SectionCard title="Skills you're working on" id={SECTIONS.working.id}>
      {marked.length > 0 ? (
        // One full-width row per skill, so the rows line up whether or not
        // their text wraps.
        <ul className="space-y-3">
          {marked.map(({ skill, used, recommended: isRecommended }) => (
            <li
              key={skill}
              className="flex w-full min-w-0 items-center gap-2 rounded-2xl border-2 border-foreground/50 px-4 py-2"
            >
              {used ? (
                <Check aria-hidden="true" className="size-5 shrink-0" />
              ) : (
                <Minus aria-hidden="true" className="size-5 shrink-0" />
              )}
              <span className="min-w-0 break-words">
                <strong>{skill}</strong>
                {/* In words, so the icon is never the only cue. */}
                <span className="text-sm">
                  {" "}
                  {isRecommended && "· recommended "}
                  {used ? "· used in this career" : "· not used in this career"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-1">
          <p>You haven&apos;t picked any skills to learn yet.</p>
          <Link href="/updated-pathways" className={pageLinkClass}>
            Pick up to 3 skills on Updated Pathways
          </Link>
        </div>
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// #2 and #3
// ---------------------------------------------------------------------------

// Top 3 picks other than the career the page leads with, numbered as picked.
function OtherPicks({
  picks,
  outlookStatus,
}: {
  picks: { summary: CareerSummary; pickNumber: number }[];
  // Said rather than a false "Not published" while loading or failed.
  outlookStatus: OutlookStatus;
}) {
  return (
    <SectionCard title="Your other picks" id={SECTIONS.others.id}>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {picks.map(({ summary, pickNumber }) => {
          const name = careerName(summary);
          const typical = summary.wages?.typical;
          return (
            <li
              key={summary.code}
              className={`${TILE} gap-2`}
            >
              <p className="text-sm font-bold">#{pickNumber} Top 3 pick</p>
              <h3 className={H3}>{name}</h3>
              <dl className="space-y-1">
                <OtherPickFact term="Match score">
                  {summary.score !== undefined ? `${summary.score} out of 100` : "Not saved"}
                </OtherPickFact>
                <OtherPickFact term="Typical wage">
                  {typical ? `${formatCurrency(typical.yearly)}/yr` : "Not published"}
                </OtherPickFact>
                <OtherPickFact term="Nova Scotia outlook">
                  {outlookStatus === "loading"
                    ? "Loading..."
                    : outlookStatus === "error"
                      ? "Couldn't load"
                      : (summary.outlook ?? "Not published")}
                </OtherPickFact>
              </dl>
              {summary.jobBankUrl && (
                <p className="mt-auto">
                  <a href={summary.jobBankUrl} className={pageLinkClass}>
                    See Nova Scotia job postings for {name} on Job Bank
                  </a>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

function OtherPickFact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-x-2">
      <dt className="font-bold">{term}:</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// No picks, and starting over
// ---------------------------------------------------------------------------

// Picks left out because they aren't in the current matches, named so the
// user knows why and where to fix it.
function StalePicks({ codes }: { codes: string[] }) {
  const titles = codes.map((code) => findCareerById(code)?.title ?? `NOC ${code}`);
  return (
    <section aria-label="Picks left out" className={cardClass}>
      <p>
        {codes.length === 1 ? "One of your saved picks is" : `${codes.length} of your saved picks are`}{" "}
        no longer in your career matches, so this page leaves{" "}
        {codes.length === 1 ? "it" : "them"} out:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        {titles.map((title, index) => (
          <li key={codes[index]} className="break-words">
            {title}
          </li>
        ))}
      </ul>
      <Link href="/current-pathways" className={pageLinkClass}>
        Review your Top 3 on Current Pathways
      </Link>
    </section>
  );
}

function NoPicks() {
  return (
    <SectionCard title="Pick your top careers first">
      <p>
        Choose up to three careers you like on Current Pathways, and this page
        will show what they pay, their outlook in Nova Scotia, and the skills
        that get you there.
      </p>
      <Link href="/current-pathways" className={pageLinkClass}>
        Choose your Top 3 on Current Pathways
      </Link>
    </SectionCard>
  );
}
