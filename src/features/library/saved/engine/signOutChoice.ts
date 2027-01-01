export type SignOutChoice = "ask" | "remove" | "keep";

// Stored sign-out choices; the ask option is also the fallback when nothing matches.
const CHOICE_ASK: SignOutChoice = "ask";
const CHOICE_REMOVE: SignOutChoice = "remove";
const CHOICE_KEEP: SignOutChoice = "keep";

export const SIGN_OUT_CHOICES: readonly SignOutChoice[] = [
  CHOICE_ASK,
  CHOICE_REMOVE,
  CHOICE_KEEP,
];

export function parseSignOutChoice(value: string | null): SignOutChoice {
  for (const choice of SIGN_OUT_CHOICES) {
    if (choice === value) return choice;
  }
  return CHOICE_ASK;
}

export function shouldAskBeforeSignOut(state: {
  signOutChoice: SignOutChoice;
  records: readonly unknown[];
}): boolean {
  return state.signOutChoice === CHOICE_ASK && state.records.length > 0;
}

export function resolveKeepOnSignOut(
  choice: SignOutChoice,
  answer: boolean | null,
): boolean {
  if (answer !== null) return answer;
  return choice === CHOICE_KEEP;
}
