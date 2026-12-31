'use client';

/**
 * Renders backend-sanitized semantic HTML job descriptions safely with clean editorial typography.
 * Backend `sanitize_job_html()` strips all scripts, styles, event handlers, iframes, images,
 * forms, and non-HTTP links before returning `description_html` / `role_description_html`.
 */
export function SanitizedJobDescription({
  html,
  plainFallback,
  className = '',
}: {
  html?: string;
  plainFallback?: string;
  className?: string;
}) {
  if (html && html.trim()) {
    return (
      <div
        className={`job-prose ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  if (plainFallback && plainFallback.trim()) {
    return (
      <div className={`job-prose whitespace-pre-wrap ${className}`}>
        {plainFallback}
      </div>
    );
  }
  return null;
}
