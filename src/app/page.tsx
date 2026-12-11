import { redirect } from 'next/navigation';

// The public website arrives in Phase 9. Until then the root opens the sign-in page.
export default function Home() {
  redirect('/login');
}
