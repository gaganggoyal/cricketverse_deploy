// Old links and cached pages must not be able to start new subscriptions.
// Existing payment notifications still go to the separate webhook route.
export function POST() {
  return Response.json({ error: 'QuickCric is free to play. Checkout is closed.' }, { status: 410 })
}
