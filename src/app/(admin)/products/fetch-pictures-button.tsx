'use client';
import { useFormStatus } from 'react-dom';

export function FetchPicturesButton({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return <button className="btn secondary" type="submit" disabled={pending}>{pending ? busy : label}</button>;
}
