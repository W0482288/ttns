// "use client" makes this a Client Component. It's needed because we use
// useState, react-hook-form and click handlers, which only run in the browser.
"use client";

import { useEffect, useRef, useState } from "react";
import { useForm, FormProvider } from "react-hook-form";
import {
  profileSteps,
  profileDefaultValues,
  profileDevValues,
  withSavedValues,
} from "./profileSteps";
import FieldsStep from "./FieldsStep";
import ReviewStep from "./ReviewStep";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { saveProfile } from "@/lib/journey-progress";

// All steps: the field steps from profileSteps, then the read-only review,
// which has no fields of its own. currentStep is just an index into this array.
const steps = [
  ...profileSteps,
  { key: "review", title: "Review your profile" },
];
const reviewStep = steps.length - 1;
const wrappingActionButtonClass =
  "h-auto min-h-9 min-w-0 max-w-full w-fit shrink whitespace-normal text-center leading-tight";

/**
 * @param {Object} props
 * @param {(submitted: boolean) => void} [props.onSubmittedChange] Tells the
 *   parent when the form is completed (true) or started over (false), so the
 *   page can show its Continue button. Optional: callers that don't care can
 *   render `<ProfileForm />`.
 * @param {Object} [props.initialValues] Previously saved profile data
 *   (journey.profile), grouped by step key. Prefills the form and lands
 *   returning users on the Review step so they can see what they entered;
 *   fields with no saved value fall back to the empty default.
 */
export default function ProfileForm({ onSubmittedChange, initialValues }) {
  // react-hook-form holds all form values. They survive step changes because
  // unmounted fields keep their values by default (shouldUnregister: false).
  // NOTE: defaultValues are read once at mount — the page renders this form
  // only after journey state hydrates, so initialValues is the persisted one,
  // not the pre-read default.
  const methods = useForm({
    // Check a field when the user leaves it, then again on every keystroke,
    // so an error disappears as soon as it's fixed.
    mode: "onTouched",
    defaultValues: withSavedValues(profileDefaultValues, initialValues),
  });
  const [currentStep, setCurrentStep] = useState(
    // Returning users (saved profile) land on the Review so they can see —
    // and edit via the section Edit buttons — everything they entered,
    // instead of starting over at "Personal info". First-time users have no
    // initialValues and get the wizard from its first step.
    initialValues ? reviewStep : 0
  );
  // True after clicking Edit on the review, so Next goes straight back to the
  // review instead of walking through the remaining steps again.
  const [editingFromReview, setEditingFromReview] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const isLastStep = currentStep === reviewStep;
  const step = steps[currentStep];

  let nextLabel = "Next";
  if (isLastStep) nextLabel = "Create my profile";
  else if (editingFromReview) nextLabel = "Back to review";
  else if (currentStep === reviewStep - 1) nextLabel = "Review profile";

  // Validate only the current step's fields (e.g. everything under "personal")
  // and move on only if they all pass. shouldFocus puts the cursor in the first
  // field with an error.
  async function handleNext(e) {
    e.preventDefault();
    const valid = await methods.trigger(step.key, { shouldFocus: true });
    if (!valid) return;
    if (editingFromReview) {
      setEditingFromReview(false);
      setCurrentStep(reviewStep);
    } else {
      setCurrentStep(currentStep + 1);
    }
  }

  // Called by the review's Edit buttons with the step to go back to.
  function handleEdit(step) {
    setEditingFromReview(true);
    setCurrentStep(step);
  }

  // handleSubmit validates every field first and only calls this if all pass.
  function onSubmit(data) {
    // data holds every validated value, grouped by step. This is the place to
    // store or work with it. For now saveProfile keeps it in localStorage
    // (see lib/journey-progress.ts), where later journey steps can read it
    // with useJourneyProgress(). Swap this call to save it somewhere else.
    saveProfile(data);
    setSubmitted(true);
    onSubmittedChange?.(true);
  }

  function startOver() {
    methods.reset(profileDefaultValues);
    setCurrentStep(0);
    setEditingFromReview(false);
    setSubmitted(false);
    onSubmittedChange?.(false);
  }

  // The submitted card is only a confirmation — it shows no data. "View my
  // profile" drops back into the Review of what was just saved, which is the
  // same view returning users land on. From there the user can edit and
  // re-submit, or move on with the page's Continue (the saved journey profile
  // keeps that visible either way).
  function viewProfile() {
    setSubmitted(false);
    setEditingFromReview(false);
    setCurrentStep(reviewStep);
  }

  // DEV TOOL — remove before launch (with profileDevValues). Loads the sample
  // values into every field and jumps straight to the review, so walking the
  // journey takes two clicks (this, then "Create my profile") instead of
  // retyping the form.
  function fillForDev() {
    methods.reset(profileDevValues);
    // If Review's Edit was used, editingFromReview would bend the next flow;
    // the jump below must behave like a fresh arrival at the review.
    setEditingFromReview(false);
    setCurrentStep(reviewStep);
  }

  // Reset journey (the sidebar dev tool) wipes the saved profile from journey
  // state — but this form is already mounted and useForm only reads its
  // defaultValues once, so without this the old values stay on screen. The
  // effect watches the saved-profile signal and drops the form back to
  // blank-and-unsubmitted the moment the profile disappears. Only the
  // present→absent direction matters: present→present is a re-save, which
  // must keep local state, and absent→present is an initial submit.
  const lastHadSavedProfile = useRef(Boolean(initialValues));
  useEffect(() => {
    const hasNext = Boolean(initialValues);
    if (lastHadSavedProfile.current && !hasNext) {
      methods.reset(profileDefaultValues);
      setCurrentStep(0);
      setEditingFromReview(false);
      setSubmitted(false);
      onSubmittedChange?.(false);
    }
    lastHadSavedProfile.current = hasNext;
    // journey.profile's identity only changes when journey state does;
    // methods and the page's setState are stable, so this fires on real
    // saves/resets, not every render.
  }, [initialValues, methods, onSubmittedChange]);

  // Card uses bg-card, which is blue in our theme, so the card body is
  // set to white and the header gets the primary brand red. pt-0 lets the
  // header reach the top edge. --card-spacing sets the card's padding.
  return (
    <Card className="w-full max-w-md bg-white dark:bg-[var(--dm-card-grey)] pt-0 text-foreground shadow-sm [--card-spacing:--spacing(6)]">
      <CardHeader className="bg-primary py-4 text-primary-foreground">
        {submitted ? (
          <>
            <CardTitle className="text-lg font-semibold">
              Profile form complete
            </CardTitle>
            <CardDescription className="text-primary-foreground/80">
              Thanks for filling out the profile form.
            </CardDescription>
          </>
        ) : (
          <>
            <CardDescription className="text-primary-foreground/80">
              Step {currentStep + 1} of {steps.length}
            </CardDescription>
            <CardTitle className="text-lg font-semibold">
              {step.title}
            </CardTitle>
            {/* value is a percentage. The **:data-[slot=...] classes restyle the
                track and indicator inside Progress: yellow bar on a light track. */}
            <Progress
              aria-label={`Profile progress: step ${currentStep + 1} of ${steps.length}`}
              value={((currentStep + 1) / steps.length) * 100}
              className="mt-2 **:data-[slot=progress-indicator]:bg-secondary **:data-[slot=progress-track]:h-1.5 **:data-[slot=progress-track]:bg-white/20"
            />
          </>
        )}
      </CardHeader>

      {/* FormProvider shares the form with every FormField inside the steps,
          which reads it with useFormContext. noValidate turns off the
          browser's own popups. Every step submits the form (button or
          Enter key): steps 1-3 go to the next step, the last one submits. */}
      <CardContent className="bg-white text-foreground dark:bg-[var(--dm-card-grey)]">
        {submitted ? (
          <p role="status">
            The profile form was completed. Your profile is saved in this
            browser.
          </p>
        ) : (
          <FormProvider {...methods}>
            <form
              id="profile-form"
              onSubmit={
                isLastStep ? methods.handleSubmit(onSubmit) : handleNext
              }
              noValidate
            >
              {/* Render only the current step. key makes React start fresh
                  when the step changes. */}
              {isLastStep ? (
                <ReviewStep onEdit={handleEdit} />
              ) : (
                <FieldsStep key={step.key} step={step} />
              )}
            </form>
          </FormProvider>
        )}
      </CardContent>

      {/* The buttons are outside the <form>, so form="profile-form" connects
          the submit button to it. */}
      <CardFooter className="justify-between bg-white text-foreground dark:bg-[var(--dm-card-grey)]">
        {submitted ? (
          <div className="flex w-full flex-nowrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={startOver}
              className={wrappingActionButtonClass}
            >
              Start another profile
            </Button>
            <Button
              type="button"
              size="lg"
              onClick={viewProfile}
              className={`${wrappingActionButtonClass} ml-auto`}
            >
              View my profile
            </Button>
          </div>
        ) : (
          <>
            {/* DEV TOOL — left out of production builds, same as the
                "Reset journey" button. */}
            <div className="flex min-w-0 items-center gap-1">
              {process.env.NODE_ENV !== "production" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={fillForDev}
                  className="h-auto min-h-7 min-w-0 max-w-full w-fit shrink whitespace-normal text-center leading-tight"
                >
                  Autofill (dev)
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={() => setCurrentStep(currentStep - 1)}
                disabled={currentStep === 0}
              >
                Back
              </Button>
            </div>
            <Button
              type="submit"
              form="profile-form"
              size="lg"
              className={wrappingActionButtonClass}
            >
              {nextLabel}
            </Button>
          </>
        )}
      </CardFooter>
    </Card>
  );
}
