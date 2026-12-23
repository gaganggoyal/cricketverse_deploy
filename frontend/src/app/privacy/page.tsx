import type { Metadata } from 'next'
import { PolicyPage } from '../_info/PolicyPage'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How QuickCric handles your data, cookies and advertising.',
}

export default function PrivacyPage() {
  return (
    <PolicyPage title="Privacy Policy" updated="23 December 2026">
      <section>
        <h2>What QuickCric is</h2>
        <p>
          QuickCric is a cricket match simulator. You can play as a guest or create an
          account to keep scorecards across devices.
        </p>
      </section>
      <section>
        <h2>Data we collect</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>When you sign up we store your email address, display name and a bcrypt hash of your password on our server.</li>
          <li>When you sign in, QuickCric can save your completed scorecards to your account. Guest scorecards stored in this browser can sync to the next account that signs in here.</li>
          <li>Server logs can include technical data such as IP address and browser type. We use these to maintain and protect the service.</li>
        </ul>
        <p className="mt-2">We do not sell your personal data.</p>
      </section>
      <section>
        <h2>Cookies and browser storage</h2>
        <p>
          We use a session cookie to keep you signed in. Your browser stores your match
          setup, recent matches, replays and any commentary recordings you save.
          Anyone using the same browser profile may be able to see local matches, even after
          you sign out. Clearing site data signs you out and removes local saves, including
          any results that have not synced.
        </p>
      </section>
      <section>
        <h2>Advertising</h2>
        <p>
          When advertising is enabled, Google AdSense and its partners may use cookies
          to show ads based on your interests and prior visits to this and other websites.
          You can opt out of personalised advertising at{' '}
          <a className="text-[var(--lime)] underline" href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Google Ads Settings</a>{' '}
          or learn more about{' '}
          <a className="text-[var(--lime)] underline" href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener noreferrer">how Google uses ads</a>.
        </p>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>
          To request deletion of your account and match history or ask about your data, email{' '}
          <a className="break-words text-[var(--lime)] underline" href="mailto:indiaoffers.in@gmail.com">indiaoffers.in@gmail.com</a>.
        </p>
      </section>
      <section>
        <h2>Children</h2>
        <p>QuickCric is a general-audience game and is not directed at children under 13.</p>
      </section>
      <section>
        <h2>Changes</h2>
        <p>If this policy changes, the date at the top of this page will be updated.</p>
      </section>
    </PolicyPage>
  )
}
