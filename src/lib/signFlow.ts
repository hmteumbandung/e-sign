/** Logika murni alur tanda tangan berurutan (untuk pesan WhatsApp ke penandatangan berikutnya). */
type Step = { id: string; step: number; status: string; signer_name: string; owner_id?: string | null; user_id?: string | null };
type Owner = { id: string; user_id?: string | null; phone?: string | null };

/** Penandatangan berikutnya = langkah berstatus pending dengan nomor urut terkecil, selain langkah aktif. */
export function nextPending<T extends Step>(steps: T[], activeId?: string | null): T | undefined {
  return steps.filter((s) => s.status === 'pending' && s.id !== activeId).sort((a, b) => a.step - b.step)[0];
}

/** Nomor HP penerima: lewat owner_id, lalu lewat akun (user_id) yang tertaut ke pengurus. */
export function phoneForStep(step: Pick<Step, 'owner_id' | 'user_id'>, owners: Owner[]): string | null {
  const byOwner = step.owner_id ? owners.find((o) => o.id === step.owner_id)?.phone : null;
  if (byOwner) return byOwner;
  const byUser = step.user_id ? owners.find((o) => o.user_id === step.user_id)?.phone : null;
  return byUser || null;
}

/** Catatan urutan untuk pesan: "Giliran Anda (urutan ke-2 dari 3). Sudah ditandatangani: Ani." */
export function chainNote(steps: Step[], nextId: string, justSignedId?: string | null): string {
  const ordered = [...steps].sort((a, b) => a.step - b.step);
  const pos = ordered.findIndex((s) => s.id === nextId);
  if (pos < 0) return '';
  const signed = ordered.filter((s) => s.id === justSignedId || s.status === 'signed').map((s) => s.signer_name).filter(Boolean);
  return `Giliran Anda (urutan ke-${pos + 1} dari ${ordered.length}).${signed.length ? ` Sudah ditandatangani: ${signed.join(', ')}.` : ''}`;
}
