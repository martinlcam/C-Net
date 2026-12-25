/*
 * What a click on a box on the shelf does, in order. The start call goes out in the click
 * itself, before anything is animated: the box going in is slow (INSERT_MS in
 * console-phase.ts) so that it covers the machine's real loading, and it must never hold the
 * call up. Kept apart from the shelf so the order can be tested.
 */
export type PickSteps = {
  /** Put the stage on the page with the box set off (and, if wanted, the screen held). */
  show: () => void
  /** Ask for full screen, in the click, as browsers want. */
  goFull: () => void
  /** The start call. */
  send: () => Promise<unknown>
  /** The call has answered, either way: the pick is over. */
  done: () => void
}

export function pickPack({ show, goFull, send, done }: PickSteps): Promise<void> {
  // First of all, before even the stage is drawn: drawing it takes a frame or more.
  const sent = send()
  show()
  goFull()
  return sent
    .then(
      () => {},
      () => {}
    )
    .finally(done)
}
