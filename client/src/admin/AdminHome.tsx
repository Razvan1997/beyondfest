import AdminLogin from '@/admin/AdminLogin'
import WorldEditor from '@/admin/WorldEditor'
import { useSession } from '@/shared/session'

/** Organizer entry: the sign-in screen until there is a session, then the world editor. */
export default function AdminHome() {
  const session = useSession('admin')
  return session ? <WorldEditor /> : <AdminLogin />
}
