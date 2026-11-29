"use client";

// Team 5 — Look Forward: pick up to three skills to learn, choose a change,
// and see how the user's top careers move, with a wage outlook for the
// career they select. Status and hand-off notes: README.md in this folder.

import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";

import {
	buildDefaultScenarios,
	buildScenarios,
	describeScenario,
	estimateWageAfterYears,
	findWage,
	medianAnnualWage,
	joinWords,
	labelRanks,
	matchPicks,
	pickWageCareer,
	pinPicks,
	projectedPaths,
	projectedEntries,
	summaryWage,
	projectOutcomes,
	rankMatches,
	scenarioKey,
	skillsUsed,
	TOP_MATCH_COUNT,
	type ProjectableMatch,
	type SkillToLearn,
} from "@/lib/projection-logic";
import type { LookForwardChoice } from "@/lib/journey-progress";
import type { Scenario } from "@/types/outcomes";

import { careerTitle, PathList, rankText, type PathRow } from "./match-list";
import { CARD, H3, MEASURE, PAGE_STACK } from "@/components/next-step/scale";

import { ScenarioPicker } from "./scenario-picker";
import { SkillPickerDialog } from "./skill-picker-dialog";
import { SummaryStrip } from "./summary-strip";
import { formatCurrency, WageProjectionCard } from "./wage-projection-card";

export interface LookForwardProps {
	// Team 4's matches for the user, in any order.
	matches: readonly ProjectableMatch[];
	// Every skill the user has today; needed to project a new skill.
	userSkills: readonly string[];
	// The user's Top 3 career picks from /current-pathways, in pick order.
	// Pinned into both lists (display only): a pick ranked below the top 3
	// still shows, with its real rank and a "Your pick #N" badge.
	careerPicks?: readonly string[];
	// Overrides the three default scenarios.
	scenarios?: readonly Scenario[];
	// Adds Step 1: the user's skill picks with a "Change skills" dialog.
	// onChange saves them; `scenarios` must then hold their "gain-skills"
	// option (see buildScenarios), which is selected.
	skillPicker?: {
		skills: readonly SkillToLearn[];
		picks: readonly string[];
		// Saved picks the cap keeps off the page, so saving doesn't drop them
		// without a word.
		hiddenPicks?: number;
		onChange: (picks: string[]) => void;
	};
	// Keeps the user's choice across visits: `saved` restores the selected
	// change, its years and the career row; onChange gets every change (null
	// when no change is selected), for /next-step to lead with.
	choice?: {
		saved?: LookForwardChoice;
		onChange: (choice: LookForwardChoice | null) => void;
	};
	// Saved alongside the choice: the career the user clicked to view wages,
	// with or without a picked change. `saved` restores it on later visits;
	// onChange saves the clicked career (null when none is in the rows).
	// /next-step leads with it when no change-backed choice exists.
	careerChoice?: {
		saved?: string;
		onChange: (code: string | null) => void;
	};
}

export function LookForward({ matches, userSkills, careerPicks, scenarios, skillPicker, choice, careerChoice }: LookForwardProps) {
	const saved = choice?.saved;
	// The user's Top 3 picks split against the matches: pinned rows come from
	// `current`; `stale` renders the note under the lists.
	const pickSplit = matchPicks(careerPicks, matches);
	// Selection is stored by key, not index, so it can't silently point at a
	// different scenario if the props change; a vanished one clears it.
	const [selectedKey, setSelectedKey] = useState<string | null>(
		saved ? scenarioKey(saved.scenario) : null,
	);
	// The career row the user clicked; until then there is no wage card.
	// Restored from the change-backed choice's career, else from the
	// standalone career saved on a click without a picked change.
	const [chosenCareer, setChosenCareer] = useState<string | null>(
		saved?.careerCode ?? careerChoice?.saved ?? null,
	);
	const [announcement, setAnnouncement] = useState("");
	const [experienceYears, setExperienceYears] = useState(
		saved?.scenario.kind === "add-experience" || saved?.scenario.kind === "combined"
			? saved.scenario.years
			: 1,
	);

	// The experience and "Do all three" options take the years chosen on the
	// experience card.
	const options = (scenarios ?? buildDefaultScenarios(matches, userSkills)).map((option) =>
		option.kind === "add-experience" || option.kind === "combined"
			? { ...option, years: experienceYears }
			: option,
	);
	const scenario = options.find((option) => scenarioKey(option) === selectedKey);
	const picks = skillPicker?.picks ?? [];
	// Today's display-ranked rows with ties kept (the rows Step 3 shows), so
	// pickWageCareer accepts every row the list renders, even one tied at #3
	// that the plain top-3 slice would cut.
	const todayRows = pathRows(undefined);
	const rows = pathRows(scenario);
	// Only a career the USER CLICKED shows the wage outlook and is saved for
	// /next-step. No silent default: clicking a change used to make today's
	// score-#1 the choice without any career click — the wage card appeared
	// and the saved lookForward pointed at a career nobody picked. A saved
	// choice whose career has left the rows (skills changed) clears, which
	// nulls the saved lookForward below; /next-step then falls back to the
	// Top-3 #1 pick.
	const shownRows = scenario ? rows : todayRows;
	const wageCareer = chosenCareer && shownRows.some((row) => row.careerId === chosenCareer)
		? chosenCareer
		: undefined;
	const wage = wageCareer
		? pickWageCareer(todayRows, scenario ? rows : undefined, wageCareer)
		: undefined;
	const wageRow = rows.find((row) => row.careerId === wageCareer);
	const todayTop = todayRows[0];
	const projectedTop = scenario ? rows[0] : undefined;
	// Careers sharing #1, so the summary doesn't name one as ahead.
	const todayTiedTop = todayRows.filter((row) => row.rank === 1);
	const projectedTiedTop = scenario ? rows.filter((row) => row.rank === 1) : [];
	const years =
		scenario?.kind === "add-experience" || scenario?.kind === "combined"
			? scenario.years
			: undefined;

	// Report the choice whenever the change, its years or the wage career
	// changes. Keyed on one combined string, so a new array identity doesn't
	// re-fire either save, and the click-only career saves even with no
	// change picked.
	const saveKey = `${scenario ? scenarioKey(scenario) : ""}|${wageCareer ?? ""}`;
	const onChoiceChange = choice?.onChange;
	const onCareerChange = careerChoice?.onChange;
	useEffect(() => {
		onChoiceChange?.(scenario && wageCareer ? { scenario, careerCode: wageCareer } : null);
		onCareerChange?.(wageCareer ?? null);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [saveKey, onChoiceChange, onCareerChange]);

	function pathRows(next: Scenario | undefined): PathRow[] {
		if (!next) {
			// Today's rows, every career tied at #N for the window cut kept.
			const ranked = rankMatches(matches);
			const labels = labelRanks(ranked);
			const all = ranked.map((match, index) => ({
				careerId: match.careerId,
				...labels[index],
				score: match.score,
			}));
			// The window keeps today's top 3; the picks append below it with
			// their real ranks (pinPicks never touches rows[0], so the wage
			// card's score-#1 default is untouched).
			return pinPicks(
				all.filter((row) => row.rank <= TOP_MATCH_COUNT),
				all,
				pickSplit.current,
			);
		}
		const outcomes = projectOutcomes(matches, next, { userSkills });
		// Today's #1 stays listed even when it drops out of the top 3, and so
		// do the picks (from projectedEntries's full pool), each with its
		// projected rank, today's rank and a "Your pick #N" badge. Appended
		// pins never take rows[0], so the wage card's defaults hold.
		return pinPicks(
			projectedPaths(matches, outcomes),
			projectedEntries(matches, outcomes),
			pickSplit.current,
		).map((outcome) => ({
			careerId: outcome.careerId,
			rank: outcome.rank,
			tied: outcome.tied,
			previousRank: outcome.previousRank,
			score: outcome.score,
			previousScore: outcome.currentScore,
			scoreShift: outcome.scoreShift,
			detail: rowDetail(next, outcome.careerId, outcome.reason),
			pickNumber: outcome.pickNumber,
		}));
	}

	function rowDetail(next: Scenario, careerId: string, reason: string): string {
		const skills =
			next.kind === "gain-skills" ? next.skills : next.kind === "gain-skill" ? [next.skill] : null;
		if (!skills) return reason;
		const match = matches.find((m) => m.careerId === careerId);
		const used = match ? skillsUsed(match, skills, userSkills) : [];
		if (used.length === 0) {
			return skills.length === 1 ? "Doesn't use this skill" : "Doesn't use these skills";
		}
		return skills.length === 1
			? next.kind === "gain-skill"
				? `Uses the recommended skill: ${used[0]}`
				: `Uses your new skill: ${used[0]}`
			: `Uses ${used.length} of your ${skills.length} new skills: ${used.join(", ")}`;
	}

	function wageSentence(careerId: string): string {
		const median = medianAnnualWage(careerId);
		return median !== undefined
			? `Showing wage for ${careerTitle(careerId)}: median ${formatCurrency(median)} a year.`
			: `Showing wage for ${careerTitle(careerId)}: wage not published.`;
	}

	// The experience estimate for a career, e.g. "about $63,000 a year after
	// 2 years". Undefined when its wages aren't published.
	function afterYearsText(careerId: string, after: number): string | undefined {
		const estimate = estimateWageAfterYears(findWage(careerId), after);
		return estimate
			? `about ${formatCurrency(estimate.annual)} a year after ${after} ${after === 1 ? "year" : "years"}`
			: undefined;
	}

	function select(next: Scenario) {
		setSelectedKey(scenarioKey(next));
		const nextRows = pathRows(next);
		// Careers tied at #1 are announced as a tie, like the summary strip
		// shows, so no one career is presented as ahead.
		const tiedTop = nextRows.filter((row) => row.rank === 1);
		const singleTop = tiedTop.length === 1 ? tiedTop[0] : undefined;
		const parts = [`Projection updated: ${describeScenario(next)}.`];
		// "New #1" only when #1 actually moved; an unchanged top isn't news.
		if (
			nextRows[0] &&
			nextRows[0].careerId !== todayTop?.careerId &&
			!tiedTop.some((row) => row.careerId === todayTop?.careerId)
		) {
			parts.push(
				singleTop
					? `New #1: ${careerTitle(singleTop.careerId)}.`
					: `Tied #1: ${joinWords(tiedTop.map((row) => careerTitle(row.careerId)))}.`,
			);
		}
		// A career only announces its wage while the user's clicked career is
		// in the projected rows (there is no implicit default any more).
		const nextWage = chosenCareer && nextRows.some((row) => row.careerId === chosenCareer)
			? chosenCareer
			: undefined;
		if (nextWage && nextWage !== wageCareer) parts.push(wageSentence(nextWage));
		if (next.kind === "add-experience" || next.kind === "combined") {
			// A tie gets one estimate per career, each naming its career; no tie
			// gets the one #1's estimate.
			for (const top of singleTop ? [singleTop] : tiedTop) {
				const estimate = afterYearsText(top.careerId, next.years);
				if (estimate) parts.push(`${careerTitle(top.careerId)}: ${estimate}.`);
			}
		}
		// Includes the scenario so switching back and forth re-announces.
		setAnnouncement(parts.join(" "));
	}

	// Choosing years selects Add experience, unless "Do all three" is
	// selected, which keeps its selection with the new years.
	function chooseYears(next: number) {
		setExperienceYears(next);
		select(
			scenario?.kind === "combined"
				? { ...scenario, years: next }
				: { kind: "add-experience", years: next },
		);
	}

	function chooseCareer(careerId: string) {
		setChosenCareer(careerId);
		setAnnouncement(wageSentence(careerId));
	}

	function changePicks(next: string[]) {
		skillPicker?.onChange(next);
		if (next.length > 0) {
			select({ kind: "gain-skills", skills: next });
		} else {
			// Back to the suggested skill, if there is one.
			const suggested = buildScenarios(matches, userSkills)[0];
			if (suggested?.kind === "gain-skill") select(suggested);
			else setSelectedKey(null);
		}
	}

	return (
		// Named, not labelled: the page's h1 ("Updated Pathways") is the
		// section's heading visually, and this component's own heading stays
		// out so it doesn't add a second style of page header to the journey.
		<section aria-label="Look Forward" className={`${PAGE_STACK} ${MEASURE}`}>
			{todayRows.length === 0 ? (
				<EmptyState />
			) : (
				<>
					<section aria-label="At a glance">
						<SummaryStrip
							picks={picks}
							today={todayTop}
							todayTied={todayTiedTop.length > 1 ? todayTiedTop.map((row) => row.careerId) : undefined}
							projected={projectedTop}
							projectedTied={
								projectedTiedTop.length > 1
									? projectedTiedTop.map((row) => row.careerId)
									: undefined
							}
							wage={
								// Only with a career the user clicked: summaryWage would
								// otherwise describe today's #1 with no click at all.
								scenario && todayTop && wageCareer
									? summaryWage(todayTop.careerId, rows, wageCareer, years)
									: undefined
							}
							years={years}
						/>
					</section>

					{skillPicker && (
						<Step title="Step 1: Pick up to 3 skills">
							<SkillPickerDialog
								skills={skillPicker.skills}
								matchCount={matches.length}
								picks={picks}
								hiddenPicks={skillPicker.hiddenPicks ?? 0}
								onSave={changePicks}
							/>
						</Step>
					)}

					<Step title={`Step ${skillPicker ? 2 : 1}: Choose a change`}>
						<p>Your matches are re-scored as if you had already made the change.</p>
						<ScenarioPicker
							scenarios={options}
							selectedKey={scenario ? selectedKey : null}
							onSelect={select}
							legend="Choose a change"
							experienceYears={experienceYears}
							onExperienceYearsChange={chooseYears}
						/>
					</Step>

					<Step title={`Step ${skillPicker ? 3 : 2}: Your new paths`}>
						<p>
							{scenario
								? "Select a career to see its wage outlook — the one you pick becomes the path your Next Step leads with."
								: "Pick a change above to see how these move, then select a career to set the path your Next Step leads with."}
						</p>
						{/* Rows glide to their new rank when the change switches (motion
						    allowed only; see PathList). */}
						<PathList rows={rows} selectedId={wageCareer} onSelect={chooseCareer} />
						{/* Plain note, OUTSIDE the list: it's not a pickable row, so
						    it must not enter PathList's FLIP/aria bookkeeping. */}
						{pickSplit.stale.length > 0 && (
							<p className="text-sm text-foreground">
								{pickSplit.stale.length === 1 ? "One" : pickSplit.stale.length}{" "}
								of your Top 3 picks{" "}
								{pickSplit.stale.length === 1 ? "is" : "are"} no longer in your
								career matches, so Look Forward leaves{" "}
								{pickSplit.stale.length === 1 ? "it" : "them"} out:{" "}
								{joinWords(pickSplit.stale.map((code) => careerTitle(code)))}.
							</p>
						)}
						{wageCareer ? (
							<WageProjectionCard
								careerId={wageCareer}
								comparedWith={wage?.comparedWith}
								comparedAs={wage?.comparedAs}
								rankLine={wageRow && rankLine(wageRow)}
								years={years}
								headingLevel="h4"
							/>
						) : scenario ? (
							// Only while a change is picked and no career is: the one-line
							// prompt instead of the card the click would show.
							<p className="text-sm text-foreground">
								Select a career above to set your path.
							</p>
						) : null}
					</Step>
				</>
			)}

			<p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
				{announcement}
			</p>
		</section>
	);
}

// The selected row's rank in words, for the wage card.
function rankLine(row: PathRow): string {
	const now = rankText(row.rank, row.tied);
	if (row.previousScore === undefined) return `${now} today`;
	if (row.previousRank === undefined) return `New to your top 3: ${now} after this change`;
	if (row.previousRank === row.rank && !row.tied) return `Still #${row.rank}`;
	return `#${row.previousRank} today → ${now} after this change`;
}

// Steps read as headings on the page, like Current Pathways: only data
// (tiles, option tiles, career rows, the wage card) carries a border, so
// the journey isn't boxes inside boxes.
function Step({ title, children }: { title: string; children: ReactNode }) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="space-y-3">
			<h3 id={id} className={H3}>
				{title}
			</h3>
			{children}
		</section>
	);
}

function EmptyState() {
	return (
		<div className={CARD}>
			<p className="font-bold">No career matches yet.</p>
			<p>Look Forward needs your current matches to project a change.</p>
			{/* Dark mode: the global dark link blue is under 2:1 on the grey
			    card, and brand red is under 3:1 as a focus outline, so both
			    switch to the dark-mode yellow here. */}
			<Link
				href="/current-pathways"
				className="inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-red dark:text-[var(--dm-brand-yellow)] dark:focus-visible:outline-[var(--dm-brand-yellow)]"
			>
				See your current pathways
			</Link>
		</div>
	);
}
