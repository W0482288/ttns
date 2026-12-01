"use client";

import { useSyncExternalStore } from "react";

import skillsData from "@/data/skills.json";
import { JOURNEY_STEPS, type JourneyStepId } from "./journey";
import type { CareerMatch } from "@/types/careers";
import type { Scenario } from "@/types/outcomes";

export const JOURNEY_STORAGE_KEY = "ttns-journey-v1";

// How many careers the user can pick as their "Top 3 Career Choices".
export const MAX_TOP_CAREERS = 3;

// Journey progress plus the payloads later wizard steps consume. Fields are
// explicit, not a bag — a new stage's data gets its own field added here the
// way savedSkills does.
export interface JourneyState {
  completed: JourneyStepId[];
  // A pseudonymous browser-local journey identifier, not an account ID.
  guestId?: string;
  savedSkills?: string[];
  // The submitted profile form values, grouped by step key, e.g.
  // { personal: { firstName, lastName }, skills: { ... }, ... }.
  selectedCareerCode?: string; // stored for team 5 (always the #1 pick)
  // The user's "Top 3 Career Choices", in the order they were picked.
  // topCareerCodes[0] is the same code as selectedCareerCode.
  topCareerCodes?: string[];
  profile?: ProfileData;
  // The matches shown on /current-pathways, persisted so /updated-pathways
  // can project them and /next-step can send them to POST /api/steps.
  savedMatches?: CareerMatch[];
  // The skill(s) the user wants to learn next (picked once on
  // /updated-pathways after its redesign; the /new-skill page that used to
  // collect them is gone, so these are optional and usually absent).
  // Deliberately NOT in savedSkills: team 6's gap detection needs them
  // missing to recommend the training step for exactly what the user asked
  // to learn.
  newSkills?: string[];
  // Team 5: the path chosen on /updated-pathways, for /next-step to lead
  // with. Saved whenever the change, its years, or the career row changes.
  lookForward?: LookForwardChoice;
  // The career the user clicked on /updated-pathways to view its wage,
  // saved even when no change was picked (the pair above needs a scenario).
  // /next-step leads with it when no change-backed choice exists; cleared
  // with the other stale data on a skills change.
  lookForwardCareer?: string;
  // Set when a skills change cleared earlier picks, so later pages can say
  // why they need re-picking; cleared once new Top 3 picks are saved.
  picksCleared?: boolean;
}

// The Look Forward change the user selected (the whole scenario, so
// /next-step can re-project it) and the career whose wage was showing.
export interface LookForwardChoice {
  scenario: Scenario;
  careerCode: string;
}

export type ProfileData = Record<string, Record<string, string>>;

const DEFAULT_STATE: JourneyState = { completed: [] };

const complete = new Set<JourneyStepId>(JOURNEY_STEPS.map((step) => step.id));

const listeners = new Set<() => void>();
let storageHooked = false;
let cachedRaw: string | null = null;
let cachedState: JourneyState = DEFAULT_STATE;

function parse(raw: string | null): JourneyState {
  if (!raw) return DEFAULT_STATE;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.completed)) return DEFAULT_STATE;
    const state: JourneyState = {
      // Ignore ids that are no longer journey pages (e.g. after a rename).
      completed: [...parsed.completed].filter(
        (id): id is JourneyStepId =>
          typeof id === "string" && complete.has(id as JourneyStepId),
      ),
    };
    if (typeof parsed.guestId === "string" && parsed.guestId.trim()) {
      // Trimmed, so a padded value from a bad writer can't be stored and sent
      // verbatim to POST /api/steps as profile.id.
      state.guestId = parsed.guestId.trim();
    }
    if (Array.isArray(parsed.savedSkills)) {
      state.savedSkills = parsed.savedSkills.map(String);
    }
    if (parsed.profile && typeof parsed.profile === "object") {
      state.profile = parsed.profile;
    }

    // Persist the selected career code for team 5 used in the journey state
    if (typeof parsed.selectedCareerCode === "string") {
      state.selectedCareerCode = parsed.selectedCareerCode;
    }

    // Read the Top 3 picks: only text codes, no repeats, at most 3.
    if (Array.isArray(parsed.topCareerCodes)) {
      const codes = [...new Set(
        (parsed.topCareerCodes as unknown[]).filter(
          (code: unknown): code is string => typeof code === "string",
        ),
      )].slice(0, MAX_TOP_CAREERS);
      if (codes.length > 0) {
        state.topCareerCodes = codes;
        state.selectedCareerCode = codes[0];
      }
    } else if (state.selectedCareerCode) {
      // Saved by an older build that only had one pick.
      state.topCareerCodes = [state.selectedCareerCode];
    }

    if (Array.isArray(parsed.newSkills)) {
      const picks = cleanSkills(parsed.newSkills as unknown[]);
      if (picks.length > 0) {
        state.newSkills = picks;
      }
    } else if (typeof parsed.newSkill === "string") {
      // A single pick persisted by earlier builds.
      const picks = cleanSkills([parsed.newSkill]);
      if (picks.length > 0) state.newSkills = picks;
    }

    // Partial corruption must not lose the rest of the journey state, so
    // invalid entries are dropped rather than rejecting the whole field.
    if (Array.isArray(parsed.savedMatches)) {
      state.savedMatches = (parsed.savedMatches as unknown[]).filter(
        (item: unknown): item is CareerMatch =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as CareerMatch).code === "string" &&
          Number.isFinite((item as CareerMatch).matchPercentage),
      );
    }

    const lookForward = parseLookForward(parsed.lookForward);
    if (lookForward) state.lookForward = lookForward;
    // The standalone clicked career (no change picked): only NOC codes.
    if (
      typeof parsed.lookForwardCareer === "string" &&
      /^\d{5}$/.test(parsed.lookForwardCareer)
    ) {
      state.lookForwardCareer = parsed.lookForwardCareer;
    }
    if (parsed.picksCleared === true) state.picksCleared = true;

    return state;
  } catch {
    return DEFAULT_STATE;
  }
}

// Saved skills to learn: only real skills (src/data/skills.json), no
// repeats, no blank or edited text. Not capped here: a journey saved before
// picks were capped keeps what it saved, and the updated-pathways dialog
// shows only the cap and warns it will drop the rest (hiddenPicks).
const KNOWN_SKILLS = new Set<string>(skillsData);
// Mirrors EXPERIENCE_YEAR_CHOICES in src/components/look-forward/scenario-picker.tsx.
const EXPERIENCE_YEARS: readonly number[] = [1, 2, 5];

function cleanSkills(raw: readonly unknown[]): string[] {
  return [
    ...new Set(
      raw
        .filter((skill): skill is string => typeof skill === "string")
        .map((skill) => skill.trim())
        .filter((skill) => KNOWN_SKILLS.has(skill)),
    ),
  ];
}

function isYearChoice(value: unknown): value is number {
  return typeof value === "number" && EXPERIENCE_YEARS.includes(value);
}

// A saved Look Forward choice, cleaned: skills as in cleanSkills, and years
// only 1, 2 or 5. Undefined if anything else is malformed, or the change
// is left with nothing to do (no real skill to learn, other years).
function parseLookForward(value: unknown): LookForwardChoice | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { scenario, careerCode } = value as Record<string, unknown>;
  if (typeof careerCode !== "string" || !/^\d{5}$/.test(careerCode)) return undefined;
  if (!scenario || typeof scenario !== "object") return undefined;
  const s = scenario as Record<string, unknown>;
  const skills = Array.isArray(s.skills) ? cleanSkills(s.skills) : undefined;

  let clean: Scenario | undefined;
  if (s.kind === "gain-skill" && typeof s.skill === "string") {
    const [skill] = cleanSkills([s.skill]);
    if (skill) clean = { kind: "gain-skill", skill };
  } else if (s.kind === "gain-skills" && skills && skills.length > 0) {
    clean = { kind: "gain-skills", skills };
  } else if (s.kind === "finish-education" && typeof s.step === "string") {
    clean = { kind: "finish-education", step: s.step };
  } else if (s.kind === "add-experience" && isYearChoice(s.years)) {
    clean = { kind: "add-experience", years: s.years };
  } else if (
    s.kind === "combined" &&
    skills &&
    typeof s.step === "string" &&
    isYearChoice(s.years)
  ) {
    clean = {
      kind: "combined",
      skills,
      step: s.step,
      years: s.years,
      ...(typeof s.recommended === "boolean" ? { recommended: s.recommended } : {}),
    };
  }
  return clean ? { scenario: clean, careerCode } : undefined;
}

function readState(): JourneyState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(JOURNEY_STORAGE_KEY);
  } catch {
    return DEFAULT_STATE; // broken/private-mode storage: journey still works
  }
  if (raw === cachedRaw) return cachedState;
  cachedRaw = raw;
  cachedState = parse(raw);
  return cachedState;
}

function notify() {
  for (const listener of listeners) listener();
}

function handleStorage(event: StorageEvent) {
  // A null key means clear(); otherwise only react to our own key.
  if (event.key === JOURNEY_STORAGE_KEY || event.key === null) notify();
}

function subscribe(listener: () => void) {
  if (typeof window !== "undefined" && !storageHooked) {
    // setItem only notifies other tabs via "storage"; same-tab writes notify
    // the listener set below, keeping sidebar and drawer in sync.
    window.addEventListener("storage", handleStorage);
    storageHooked = true;
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function writeState(state: JourneyState) {
  try {
    window.localStorage.setItem(JOURNEY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // not persistable — the in-memory cache keeps the session usable
  }
  cachedRaw = null;
  cachedState = state;
  notify();
}

export function markStepComplete(id: JourneyStepId) {
  const state = readState();
  if (state.completed.includes(id)) return;
  writeState({ ...state, completed: [...state.completed, id] });
}

// Persists the /skills selection and marks that page complete. Different
// skills mean different matches, so it drops the stale match data (saved
// matches, the skills picked to learn, the Look Forward choice) and resets
// the later steps, as saveTopCareers does. The Top 3 picks themselves are
// KEPT: /api/match pins them with their fresh ranks on /current-pathways,
// so the user can keep an earlier pick or replace it after a skills change
// instead of losing it. Re-saving the same skills — in any order, which
// order doesn't affect the matcher — changes nothing.
export function saveSkills(skills: string[]) {
  const state = readState();
  // The same selection in a different order (re-saving after un-toggling and
  // re-toggling a skill on /skills) mustn't count as a skills change, which
  // clears the picks and the later steps.
  const sameSkills =
    state.savedSkills !== undefined &&
    state.savedSkills.length === skills.length &&
    state.savedSkills.every((skill) => skills.includes(skill));
  const withSkills: JourneyStepId[] = state.completed.includes("skills")
    ? state.completed
    : [...state.completed, "skills"];
  const completed = withSkills.filter(
    (id) =>
      sameSkills ||
      (id !== "current-pathways" &&
        id !== "updated-pathways" &&
        id !== "next-step"),
  );
  if (sameSkills && completed.length === state.completed.length) return;

  const next: JourneyState = { ...state, completed, savedSkills: [...skills] };
  if (!sameSkills) {
    // The picks (topCareerCodes/selectedCareerCode) stay so /current-pathways
    // can pin them with their fresh ranks; the first refetch there saves
    // them into savedMatches again, keeping Team 6's request builder happy.
    delete next.savedMatches;
    // A skill picked to learn may be one the user now has.
    delete next.newSkills;
    delete next.lookForward;
    // The clicked career is as stale as the rest.
    delete next.lookForwardCareer;
  }
  writeState(next);
}

// Persists the submitted profile form values for the wizard's later steps.
// The page's Continue button marks the step complete, so this doesn't.
export function saveProfile(profile: ProfileData) {
  writeState({ ...readState(), profile });
}

// Called at the integration boundary, including for journeys saved before this
// field existed. Resetting the journey removes this ID with the other data.
export function ensureGuestJourneyId() {
  const state = readState();
  if (state.guestId || !state.profile) return;
  writeState({ ...state, guestId: newGuestJourneyId() });
}

// A guest journey ID. crypto.randomUUID needs a secure context (https or
// localhost), so a demo served over http://<lan-ip> has none, and older
// browsers (Safari < 15.4) never had it; getRandomValues also works from
// non-secure contexts in the browsers that have Web Crypto at all. When even
// that is missing, the timestamp-based fallback stays unique to this browser.
function newGuestJourneyId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `guest-${crypto.randomUUID()}`;
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    // Formatted like a UUID so the shapes stay consistent.
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
    const at = (start: number, end: number) => hex.slice(start, end).join("");
    return `guest-${at(0, 4)}-${at(4, 6)}-${at(6, 8)}-${at(8, 10)}-${at(10, 16)}`;
  }
  return `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// Select, replace, or unselect a career. Changing the choice invalidates later
// journey steps so a previous continuation does not remain falsely complete.
export function saveSelectedCareer(code: string | null) {
  const state = readState();
  const previous = state.selectedCareerCode ?? null;
  if (code === previous) return;

  const completed = state.completed.filter(
    (id) =>
      id !== "current-pathways" &&
      id !== "updated-pathways" &&
      id !== "next-step",
  );
  const next: JourneyState = { ...state, completed };
  if (code === null) {
    delete next.selectedCareerCode;
  } else {
    next.selectedCareerCode = code;
  }
  writeState(next);
}

// Saves the user's Top 3 picks (in pick order). The #1 pick is also saved as
// selectedCareerCode so Team 5's /updated-pathways keeps working unchanged.
// Changing the picks resets later journey steps, like saveSelectedCareer.
export function saveTopCareers(codes: string[]) {
  const state = readState();
  const picks = [...new Set(codes)].slice(0, MAX_TOP_CAREERS);
  const previous = state.topCareerCodes ?? [];

  const unchanged =
    picks.length === previous.length &&
    picks.every((code, i) => code === previous[i]);
  if (unchanged) return;

  const completed = state.completed.filter(
    (id) =>
      id !== "current-pathways" &&
      id !== "updated-pathways" &&
      id !== "next-step",
  );
  const next: JourneyState = { ...state, completed };
  if (picks.length === 0) {
    delete next.topCareerCodes;
    delete next.selectedCareerCode;
  } else {
    next.topCareerCodes = picks;
    next.selectedCareerCode = picks[0];
    delete next.picksCleared;
  }
  writeState(next);
}

// Persists the /current-pathways matches for /updated-pathways and /next-step.
// Callers only pass non-empty result sets, and the page's career pick persists
// selectedCareerCode, so this doesn't mark anything complete.
export function saveMatches(matches: CareerMatch[]) {
  writeState({ ...readState(), savedMatches: [...matches] });
}

// Persists the picks for the add-skills option on /updated-pathways (any
// number, stored in pick order) for the projection and next-step pages. Kept
// for that page's redesign; nothing calls it until then.
export function saveNewSkills(skills: string[]) {
  writeState({ ...readState(), newSkills: [...skills] });
}

// Saves (or with null, clears) the Look Forward choice. Skips the write when
// nothing changed, so callers can save on every render-driven change.
export function saveLookForward(choice: LookForwardChoice | null) {
  const state = readState();
  const previous = state.lookForward ?? null;
  if (JSON.stringify(previous) === JSON.stringify(choice)) return;
  const next: JourneyState = { ...state };
  if (choice === null) delete next.lookForward;
  else next.lookForward = { scenario: choice.scenario, careerCode: choice.careerCode };
  writeState(next);
}

// Saves (or with null, clears) the career the user clicked on
// /updated-pathways to view its wage. Independent of the change-backed
// Look Forward choice: clicking a career without picking a change still
// counts, and /next-step leads with it (after that choice) when it's in
// the saved matches.
export function saveLookForwardCareer(code: string | null) {
  const state = readState();
  const previous = state.lookForwardCareer ?? null;
  if ((code ?? null) === previous) return;
  const next: JourneyState = { ...state };
  if (typeof code === "string" && /^\d{5}$/.test(code)) next.lookForwardCareer = code;
  else delete next.lookForwardCareer;
  writeState(next);
}

export function resetJourney() {
  try {
    window.localStorage.removeItem(JOURNEY_STORAGE_KEY);
  } catch {
    // nothing to clear
  }
  cachedRaw = null;
  cachedState = DEFAULT_STATE;
  notify();
}

const noopSubscribe = () => () => {};

// SSR-safe access to the journey state. Before hydration this returns the
// empty default, which matches the server HTML; the `hydrated` flag lets
// gate components suppress the default-locked flash on first paint.
export function useJourneyProgress(): {
  journey: JourneyState;
  hydrated: boolean;
} {
  const journey = useSyncExternalStore(
    subscribe,
    readState,
    () => DEFAULT_STATE,
  );
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  return { journey, hydrated };
}
