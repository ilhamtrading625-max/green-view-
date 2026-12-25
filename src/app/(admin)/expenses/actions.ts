'use server';
import { redirect } from 'next/navigation';
import { addExpense } from '@/lib/core/expenses.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

export async function saveExpense(form: FormData): Promise<void> {
  const user = await currentUser();
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    await addExpense(await dbReady(), user, {
      date: String(form.get('date') ?? ''), categoryId: Number(form.get('category')), amount: Number(String(form.get('amount') ?? '').replace(/,/g, '')),
      description: String(form.get('description') ?? ''), method: form.get('method') === 'bank' ? 'bank' : 'cash',
    });
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/expenses?add=1&error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/expenses?ok=${encodeURIComponent('Expense saved.')}`);
}
