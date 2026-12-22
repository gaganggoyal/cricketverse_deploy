import { SetupGate } from '@/components/setup/WizardShell'
import './setup.css'

export default function SetupLayout({ children }: { children: React.ReactNode }) {
  return <main className="qc-wizard"><SetupGate>{children}</SetupGate></main>
}
