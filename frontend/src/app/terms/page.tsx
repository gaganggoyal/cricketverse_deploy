import type { Metadata } from 'next'
import { PolicyPage } from '../_info/PolicyPage'

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'How QuickCric works, what gets saved and the terms of using the cricket simulator.',
}

export default function TermsPage() {
  return (
    <PolicyPage title="Terms of Service" updated="23 December 2026">
      <section>
        <h2>Playing QuickCric</h2>
        <p>
          QuickCric is a free cricket simulator for entertainment. You can play as a guest,
          choose the teams and conditions, and watch the match unfold ball by ball.
          All match formats, grounds and tournaments are available without a subscription.
        </p>
      </section>
      <section>
        <h2>Players and results</h2>
        <p>
          QuickCric generates the scores, commentary and replays you see in the game.
          Team lists and player ratings can differ from current squads and career records.
          The showcase uses fictional teams and scripted finishes.
          QuickCric is not affiliated with any cricket board, player, or agency.
        </p>
      </section>
      <section>
        <h2>Saving a match</h2>
        <p>
          Guest scorecards, unfinished matches and replays are stored in your browser.
          Guest scorecards can sync to the next account that signs in on this browser.
          Clearing site data can erase your replays and any progress or results that have
          not synced.
        </p>
      </section>
      <section>
        <h2>Acceptable use</h2>
        <p>
          You may use QuickCric for personal entertainment. You may not use the service to
          generate content for commercial use without written permission, reverse-engineer
          the simulation engine, or attempt to abuse the platform.
        </p>
      </section>
      <section>
        <h2>Limitation of liability</h2>
        <p>
          QuickCric is provided &quot;as is&quot;. We are not liable for service interruptions,
          simulation inaccuracies, or any indirect damages. Total liability is limited to the
          amount paid in the last 12 months.
        </p>
      </section>
      <section>
        <h2>Changes to terms</h2>
        <p>
          We may update these terms from time to time. We will notify you by email at least
          14 days before significant changes take effect. Continued use of the service
          constitutes acceptance of updated terms.
        </p>
      </section>
    </PolicyPage>
  )
}
