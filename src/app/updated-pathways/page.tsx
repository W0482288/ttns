"use client";

import { useEffect } from "react";

import skillsData from "@/data/skills.json";
import { LookForward } from "@/components/look-forward/look-forward";
import { JourneyStepPage } from "@/components/journey-step-page";
import { toProjectable } from "@/lib/match-adapter";
import {
  markStepComplete,
  saveLookForward,
  saveLookForwardCareer,
  saveNewSkills,
  useJourneyProgress,
} from "@/lib/journey-progress";
import {
  buildScenarios,
  MAX_SKILL_PICKS,
  rankSkillsToLearn,
} from "@/lib/projection-logic";

// Journey step 3. Team 5's Look Forward over the matches persisted at
// /current-pathways: the user's skill picks, an education step named by the
// profile's degree, or a year of experience, with a wage card that follows
// the projected #1.
export default function UpdatedPathwaysPage() {
  const { journey, hydrated } = useJourneyProgress();

  // Completing this page = having made the choice it exists for: a career
  // clicked to view wages (with or without a change picked). The bottom
  // Continue also completes it, so revisits never leave Forward locked.
  // Idempotent; keyed on the saved choice, so re-renders don't write again.
  const hasChoice = Boolean(journey.lookForward ?? journey.lookForwardCareer);
  useEffect(() => {
    if (hasChoice) markStepComplete("updated-pathways");
  }, [hasChoice]);

  const matches = toProjectable(journey.savedMatches ?? []);
  const userSkills = journey.savedSkills ?? [];
  // Older journeys could save more picks; Look Forward uses the first three.
  const savedPicks = journey.newSkills ?? [];
  const picks = savedPicks.slice(0, MAX_SKILL_PICKS);
  const scenarios = buildScenarios(
    matches,
    userSkills,
    picks,
    journey.profile?.education?.degree,
  );

  return (
    <JourneyStepPage
      pageId="updated-pathways"
      nextHref="/next-step"
      description="How your pathways change as education, experience, and new skills come into the picture."
      contentClassName="max-w-5xl"
    >
      {hydrated ? (
        <div className="space-y-6">
          <LookForward
            matches={matches}
            userSkills={userSkills}
            // The user's Top 3 picks from /current-pathways, pinned into both
            // lists so a pick ranked below the top 3 still shows.
            careerPicks={journey.topCareerCodes}
            scenarios={scenarios}
            skillPicker={{
              skills: rankSkillsToLearn(matches, userSkills, skillsData),
              picks,
              hiddenPicks: Math.max(0, savedPicks.length - MAX_SKILL_PICKS),
              onChange: saveNewSkills,
            }}
            choice={{ saved: journey.lookForward, onChange: saveLookForward }}
            careerChoice={{ saved: journey.lookForwardCareer, onChange: saveLookForwardCareer }}
          />

          <p className="text-sm text-foreground">
            Estimates only. Projections re-score your saved top matches;
            re-check Current Pathways as you grow.
          </p>
        </div>
      ) : (
        <p>Loading your saved progress ...</p>
      )}
    </JourneyStepPage>
  );
}
