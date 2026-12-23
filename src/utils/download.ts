export function sanitizeBrowserFilename(name: string, fallback: string = 'lexicon-export'): string {
  const cleaned = name
    .normalize('NFC')
    .replace(/[\r\n"\\/:*?<>|;\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export async function triggerDownloadFromUrl(url: string, fallbackFileName: string): Promise<void> {
  const res = await fetch(url, { method: 'GET', cache: 'no-store' });
  if (!res.ok) {
    let message = 'Không thể tải xuống tệp.';
    try {
      const data = (await res.json()) as { error?: unknown };
      if (typeof data.error === 'string' && data.error.trim().length > 0) {
        message = data.error;
      }
    } catch {
      // Keep default Vietnamese error message.
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = sanitizeBrowserFilename(fallbackFileName);
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1_000);
  }
}
