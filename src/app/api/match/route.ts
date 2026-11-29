import { NextResponse } from "next/server";

import skills from "@/data/skills.json";
import { getSavedCareerMatch, matchCareers } from "@/lib/career-data";

import type { MatchRequest } from "@/types/careers";

const validSkills = new Set<string>(skills);

// Generous cap; the UI saves at most MAX_TOP_CAREERS (3). Duplicates are
// tolerated and deduplicated later.
const MAX_PINNED_CODES = 10;

function isValidMatchRequest(value: unknown): value is MatchRequest {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  if (!("skills" in value)) {
    return false;
  }

  const request = value as Record<string, unknown>;

  if (
    !Array.isArray(request.skills) ||
    request.skills.length === 0 ||
    request.skills.length > skills.length
  ) {
    return false;
  }

  if (
    !request.skills.every(
      (skill) => typeof skill === "string" && validSkills.has(skill),
    )
  ) {
    return false;
  }

  if (
    request.alpha !== undefined &&
    (typeof request.alpha !== "number" ||
      !Number.isFinite(request.alpha) ||
      request.alpha < 0 ||
      request.alpha > 1)
  ) {
    return false;
  }

  if (
    request.limit !== undefined &&
    (typeof request.limit !== "number" ||
      !Number.isInteger(request.limit) ||
      request.limit < 10 ||
      request.limit > 1000 ||
      request.limit % 10 !== 0)
  ) {
    return false;
  }

  if (
    request.pinnedCareerCodes !== undefined &&
    (!Array.isArray(request.pinnedCareerCodes) ||
      request.pinnedCareerCodes.length > MAX_PINNED_CODES ||
      !request.pinnedCareerCodes.every(
        (code) => typeof code === "string" && /^\d{5}$/.test(code),
      ))
  ) {
    return false;
  }

  return true;
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isValidMatchRequest(body)) {
    return NextResponse.json(
      {
        error: "Provide valid skills and an alpha between 0 and 1.",
      },
      { status: 400 },
    );
  }

  const uniqueSkills = [...new Set(body.skills)];

  const alpha = body.alpha ?? 0.3;

  // Rank all matching occupations once, so each saved pick's fresh rank is
  // known even when it falls far outside the requested window. The picks
  // never grow the window: the UI pins them with their rank instead, so a
  // pick ranked #285 can't pull all 290 matches into a single response.
  const allMatches = await matchCareers(uniqueSkills, alpha, Number.MAX_SAFE_INTEGER);
  const limit = Math.min(1000, body.limit ?? 10);
  const results = allMatches.slice(0, limit);
  const hasMore = allMatches.length > limit;

  // Rank the saved picks against the fresh matches, in pick order. A code
  // that no longer overlaps the skills (or lost its mapping) still gets its
  // full profile — it just has no rank; the UI pins it as
  // "No longer in your top 10". Only codes outside the occupation data
  // entirely get career null, rendering as a removable bare-code note.
  const pinned = await Promise.all(
    [...new Set(body.pinnedCareerCodes ?? [])].map(async (code) => {
      const index = allMatches.findIndex((match) => match.code === code);
      return {
        code,
        rank: index >= 0 ? index + 1 : null,
        career:
          index >= 0
            ? allMatches[index]
            : await getSavedCareerMatch(code, uniqueSkills, alpha),
      };
    }),
  );

  return NextResponse.json({ results, hasMore, pinned }, { status: 200 });
}