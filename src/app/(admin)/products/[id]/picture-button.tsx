'use client';
// Add / change a product picture straight from the phone: camera or gallery. The picture is made smaller in the
// browser (max 1200 px, JPEG) so big phone photos upload quickly and stay under the 2 MB limit.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { uploadPicture } from '../actions.ts';

async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('shrink'))), 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PictureButton({ productId, hasPicture, labels }: { productId: number; hasPicture: boolean; labels: { add: string; change: string; saving: string; failed: string } }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  async function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      let blob: Blob = f;
      try { blob = await shrink(f); } catch { /* send the original if the browser cannot read it */ }
      const fd = new FormData();
      fd.set('id', String(productId));
      fd.set('image', new File([blob], 'picture.jpg', { type: blob.type || 'image/jpeg' }));
      const r = await uploadPicture(fd);
      if (!r.ok) setError(r.error ?? labels.failed);
      else router.refresh();
    } catch {
      setError(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <input ref={input} type="file" accept="image/*" hidden onChange={picked} />
      <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? labels.saving : `📷 ${hasPicture ? labels.change : labels.add}`}
      </button>
      {error && <span className="muted" role="alert" style={{ color: '#b42318', fontSize: 13 }}>{error}</span>}
    </div>
  );
}
