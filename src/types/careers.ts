export type Skill = string;

export interface Occupation {
  code: string;
  title: string;
}

export interface SkillToOccupation {
  code: string;
  title: string;
  skills: string[];
}

export interface CareerMatch {
  code: string;
  title: string;

  matchPercentage: number;
  careerSkillCoverage: number;
  userSkillCoverage: number;

  requiredSkills: string[];
  matchedSkills: string[];
  missingSkills: string[];

  medianWage: number | null;
  isAnnual: boolean | null;
  wageReferencePeriod: string | null;

  outlook: string | null;
  outlookRegion: string | null;
  outlookReleaseDate: string | null;

  rationale: string;
}

export interface MatchRequest {
  skills: string[];
  alpha?: number;
  limit?: number;
  // The previously saved picks (Top 3, in pick order). They don't affect the
  // ranking — they're sent so the response can report each pick's fresh rank,
  // even when it falls outside the requested window, and the UI can pin it
  // there instead of the window growing to reach it.
  pinnedCareerCodes?: string[];
  // Outlook/wage data is Nova Scotia-only right now; if regional support
  // arrives, add the field back with route validation.
}

// A saved pick ranked against the fresh matches. rank is null when the code
// no longer overlaps the current skills (or lost its skill mapping), so it
// doesn't appear in the ranking even though the profile renders. career is
// null only when the code isn't in the occupation data at all, rendering as
// a removable bare-code note.
export interface PinnedCareerMatch {
  code: string;
  rank: number | null;
  career: CareerMatch | null;
}

export interface MatchResponse {
  results: CareerMatch[];
  hasMore?: boolean;
  pinned?: PinnedCareerMatch[];
}
