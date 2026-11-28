"use server";

import {
  isNocCode,
  isNovaScotiaOutlook,
  outlookCode,
  type OutlookRecord,
} from "@/lib/career-summary";

// Team 5 — The Next Step. job_outlook.json is 45 MB, so it stays on the
// server: /next-step asks for the Nova Scotia records of the user's Top 3
// picks only, and getCareerSummary does the rest in the browser.

// The Top 3 picks (MAX_TOP_CAREERS in src/lib/journey-progress.ts) plus the
// career of the path chosen on /updated-pathways. Not imported: that module
// is "use client", so on the server its exports are client references.
const MAX_CODES = 4;

// Loaded on first use, shared per server process: importing the 45 MB
// dataset eagerly would pay its parse cost on every cold start of the
// server action, and bloat the route bundle for requests that may ask
// for nothing.
let nsOutlookByCode: Promise<Map<string, OutlookRecord>> | undefined;

function novaScotiaByCode(): Promise<Map<string, OutlookRecord>> {
  nsOutlookByCode ??= import("@/data/job_outlook.json").then((jobOutlookData) => {
    const records = Array.isArray(jobOutlookData) ? (jobOutlookData as OutlookRecord[]) : [];
    return new Map(
      records
        .filter(isNovaScotiaOutlook)
        .map((record) => [
          outlookCode(record),
          {
            nocCode: record.nocCode,
            outlook: record.outlook,
            employmentTrends: record.employmentTrends,
            releaseDate: record.releaseDate,
            province: record.province,
            economicRegionCode: record.economicRegionCode,
            lang: record.lang,
          },
        ]),
    );
  });
  // An import failure is retried on the next call.
  nsOutlookByCode.catch(() => {
    nsOutlookByCode = undefined;
  });
  return nsOutlookByCode;
}

// The Nova Scotia outlook records for up to MAX_CODES NOC codes.
// Anything that isn't a five-digit code is ignored; unknown codes return
// nothing.
export async function getNovaScotiaOutlooks(codes: unknown): Promise<OutlookRecord[]> {
  if (!Array.isArray(codes)) return [];
  const byCode = await novaScotiaByCode();
  return [...new Set(codes.filter(isNocCode))]
    .slice(0, MAX_CODES)
    .flatMap((code) => byCode.get(code) ?? []);
}
