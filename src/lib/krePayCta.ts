/**
 * The look of KrePay's primary actions, taken from the hero's "Create invoice": a tall pill with the Kretopia glow. Every
 * main action on the feature wears it, so the one that matters on each surface is recognisable at a glance.
 */
export const KREPAY_CTA = "min-h-12 gap-2 rounded-full px-6 font-bold shadow-[var(--shadow-glow)]";
/** The same pill, stretched to the width of its container on a phone. */
export const KREPAY_CTA_BLOCK = `${KREPAY_CTA} w-full sm:w-auto`;
/** Its quiet sibling for the second action beside it. */
export const KREPAY_CTA_QUIET = "min-h-12 gap-2 rounded-full px-6 font-semibold";
