"use server";

import {
  isNocCode,
  isNovaScotiaOutlook,
  outlookCode,
  type OutlookRecord,
} from "@/lib/career-summary";
import { loadJobOutlookRecords } from "@/lib/job-outlook-data";

// Team 5 — The Next Step. job_outlook.json is 45 MB, so it stays on the
// server: /next-step asks for the Nova Scotia records of the user's Top 3
// picks only, and getCareerSummary does the rest in the browser.

// The Top 3 picks (MAX_TOP_CAREERS in src/lib/journey-progress.ts) plus the
// career of the path chosen on /updated-pathways. Not imported: that module
// is "use client", so on the server its exports are client references.
const MAX_CODES = 4;

// Loaded on first use, shared per server process: job_outlook.json is
// 45 MB, and importing it eagerly (or even with import(), which still puts
// it in this route's compile graph) pays for the whole file when the server
// action needs a handful of Nova Scotia records. See job-outlook-data.ts.
let nsOutlookByCode: Promise<Map<string, OutlookRecord>> | undefined;

function novaScotiaByCode(): Promise<Map<string, OutlookRecord>> {
  nsOutlookByCode ??= loadJobOutlookRecords().then((jobOutlookData) => {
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
