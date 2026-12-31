export function formatFresherLabel(cat?: string) {
  if (!cat) return 'fresher';
  return cat
    .replaceAll('0_2_years', '0–2 years')
    .replaceAll('0_1_years', '0–1 years')
    .replaceAll('1_3_years', '1–3 years')
    .replaceAll('_', ' ');
}

export function cleanHtmlText(raw?: string) {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isDescriptionIncomplete(text: string) {
  return !text || text.trim().length < 180;
}
