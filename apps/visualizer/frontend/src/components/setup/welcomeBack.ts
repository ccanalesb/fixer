/** Welcome back is said once per launch, on the first Home that finds setup under way. */
let said = false

export function welcomeBackPending(): boolean {
  return !said
}

export function markWelcomeBackSaid(): void {
  said = true
}
