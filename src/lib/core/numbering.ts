import type { Db } from '../db/types.ts';
import { BusinessError } from './util.ts';

/** Next document number (e.g. SI-00042). Must be called inside a transaction; the row is locked on MySQL. */
export async function nextNumber(db: Db, docType: string): Promise<string> {
  return db.tx(async (tx) => {
    const seq = await tx.one<{ id: number; prefix: string; next_number: number; padding: number }>(
      `SELECT id, prefix, next_number, padding FROM number_sequences WHERE doc_type = ?${tx.lock}`,
      [docType],
    );
    if (!seq) throw new BusinessError('no_sequence', `No number sequence for ${docType}`);
    await tx.run('UPDATE number_sequences SET next_number = next_number + 1 WHERE id = ?', [seq.id]);
    return `${seq.prefix}${String(seq.next_number).padStart(Number(seq.padding), '0')}`;
  });
}
