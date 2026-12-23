import { notFound } from 'next/navigation'
import MultiplayerPage from '../page'

export default function Invitation({ params }: { params: { roomId: string } }) {
  if (!/^[a-f0-9]{8}$/i.test(params.roomId)) notFound()
  return <MultiplayerPage />
}
