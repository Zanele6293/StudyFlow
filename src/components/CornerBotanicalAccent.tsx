import React from 'react';
import type { PlannerThemeId } from '../types';

interface CornerBotanicalAccentProps {
  theme?: PlannerThemeId;
  className?: string;
}

interface BotanicalDividerProps {
  className?: string;
}

const sharedSvgProps = {
  fill: 'none',
  'aria-hidden': true as const,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Peony blossom & wildflower stem line art (Coral & Blush Rose themes). */
const FloralMotif: React.FC<{ className: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 120"
    {...sharedSvgProps}
    style={{ color: 'var(--sf-accent-soft)' }}
    className={`pointer-events-none select-none ${className}`}
  >
    <path d="M116 4C92 22 72 48 64 102" stroke="currentColor" strokeWidth="1.15" strokeOpacity="0.2" />
    <path
      d="M84 26C77 18 66 20 65 30C55 29 51 39 58 46C55 56 66 61 74 54C82 60 92 52 89 42C97 37 94 26 84 26Z"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeOpacity="0.22"
    />
    <path
      d="M78 34C73 30 67 33 67 39C63 42 66 49 72 48C77 50 82 45 80 40C83 37 81 34 78 34Z"
      stroke="currentColor"
      strokeWidth="1"
      strokeOpacity="0.18"
    />
    <circle cx="73" cy="40" r="2.2" stroke="currentColor" strokeWidth="1" strokeOpacity="0.2" />
    <path d="M92 34C100 30 106 32 110 38" stroke="currentColor" strokeWidth="1" strokeOpacity="0.16" />
    <path d="M104 20C99 24 98 29 101 33C105 32 108 27 104 20Z" stroke="currentColor" strokeWidth="1" strokeOpacity="0.18" />
    <path d="M70 66C57 62 47 66 41 74C51 77 61 74 70 66Z" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.18" />
    <path d="M68 78C79 75 87 79 92 86C83 89 75 86 68 78Z" stroke="currentColor" strokeWidth="1" strokeOpacity="0.16" />
    <path d="M63 86C54 85 48 89 45 96C53 96 59 93 63 86Z" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.14" />
  </svg>
);

/** Minimal star/sparkle & stationery line-art corners (Pastel Notebook theme, no cartoon characters). */
const PastelStationeryMotif: React.FC<{ className: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 120"
    {...sharedSvgProps}
    style={{ color: 'var(--sf-paper-border)' }}
    className={`pointer-events-none select-none opacity-[0.18] ${className}`}
  >
    {/* Four-point minimal stars */}
    <path d="M88 18L90.5 26.5L99 29L90.5 31.5L88 40L85.5 31.5L77 29L85.5 26.5L88 18Z" stroke="currentColor" strokeWidth="1.15" />
    <path d="M104 44L105.4 48.6L110 50L105.4 51.4L104 56L102.6 51.4L98 50L102.6 48.6L104 44Z" stroke="currentColor" strokeWidth="1" />
    <path d="M62 24L63.1 27.9L67 29L63.1 30.1L62 34L60.9 30.1L57 29L60.9 27.9L62 24Z" stroke="currentColor" strokeWidth="0.95" />
    {/* Minimal tilted paperclip line doodle */}
    <path
      d="M78 58L94 42C97.5 38.5 103 38.5 106.5 42C110 45.5 110 51 106.5 54.5L84 77C79 82 71 82 66 77C61 72 61 64 66 59L85 40"
      stroke="currentColor"
      strokeWidth="1.15"
    />
    {/* Subtle curved notebook tab line & tiny dots */}
    <path d="M48 16H112" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 4" />
    <circle cx="96" cy="76" r="1.4" fill="currentColor" />
    <circle cx="72" cy="96" r="1.2" fill="currentColor" />
    <circle cx="44" cy="40" r="1.1" fill="currentColor" />
  </svg>
);

/** Dusty mauve curved rose-hip & botanical stem line art (Dusty Mauve / Migra theme). */
const MauveMotif: React.FC<{ className: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 120"
    {...sharedSvgProps}
    style={{ color: 'var(--sf-accent-soft)' }}
    className={`pointer-events-none select-none ${className}`}
  >
    <path d="M114 6C90 26 70 54 62 108" stroke="currentColor" strokeWidth="1.15" strokeOpacity="0.21" />
    <circle cx="88" cy="24" r="5" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.22" />
    <path d="M88 19L86 15M88 19L91 15" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.2" />
    <circle cx="100" cy="36" r="4" stroke="currentColor" strokeWidth="1" strokeOpacity="0.19" />
    <path d="M90 28L96 34" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.16" />
    <path d="M78 48C64 43 52 47 46 56C58 60 70 56 78 48Z" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.18" />
    <path d="M75 64C87 61 97 65 103 73C92 76 82 72 75 64Z" stroke="currentColor" strokeWidth="1" strokeOpacity="0.17" />
    <path d="M68 78C56 76 47 81 42 90C52 92 61 87 68 78Z" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.15" />
    <path d="M74 22C62 18 51 20 42 26" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.14" />
  </svg>
);

/** Eucalyptus & olive leaf sprigs (Botanical Sage theme). */
const SageMotif: React.FC<{ className: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 120"
    {...sharedSvgProps}
    style={{ color: 'var(--sf-accent-soft)' }}
    className={`pointer-events-none select-none ${className}`}
  >
    <path d="M114 4C90 26 70 58 60 112" stroke="currentColor" strokeWidth="1.15" strokeOpacity="0.21" />
    <path d="M96 18C84 12 73 16 69 26C80 31 91 27 96 18Z" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.2" />
    <path d="M98 30C106 38 106 49 97 54C90 46 90 36 98 30Z" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.18" />
    <path d="M82 40C70 35 59 40 55 50C66 55 77 50 82 40Z" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.19" />
    <path d="M83 54C92 61 92 71 84 77C76 70 76 60 83 54Z" stroke="currentColor" strokeWidth="1" strokeOpacity="0.17" />
    <path d="M71 66C59 63 49 69 47 78C57 81 67 76 71 66Z" stroke="currentColor" strokeWidth="1" strokeOpacity="0.16" />
    <path d="M70 81C78 88 77 96 70 101C64 95 64 86 70 81Z" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.14" />
    <path d="M88 22C74 14 58 10 42 12" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.13" />
    <path d="M58 12C53 6 47 5 42 8C47 12 53 14 58 12Z" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.14" />
  </svg>
);

/** Antique-gold palm frond & curved botanical leaf (Golden Palm theme). */
const PalmMotif: React.FC<{ className: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 120"
    {...sharedSvgProps}
    style={{ color: 'var(--sf-accent-soft)' }}
    className={`pointer-events-none select-none ${className}`}
  >
    <path d="M116 4C86 24 54 60 36 114" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.22" />
    <path d="M98 18C80 12 63 14 48 22" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.2" />
    <path d="M88 28C68 23 50 27 36 37" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.19" />
    <path d="M77 41C58 37 41 42 27 54" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.18" />
    <path d="M66 56C49 54 34 60 22 72" stroke="currentColor" strokeWidth="1" strokeOpacity="0.16" />
    <path d="M56 72C41 72 29 79 20 91" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.14" />
    <path d="M99 18C105 33 106 49 101 64" stroke="currentColor" strokeWidth="1" strokeOpacity="0.18" />
    <path d="M89 32C96 47 97 64 91 79" stroke="currentColor" strokeWidth="1" strokeOpacity="0.17" />
    <path d="M77 48C84 62 85 78 79 93" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.15" />
    <path d="M64 66C70 79 70 93 65 106" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.13" />
  </svg>
);

/** Slender lavender blossom sprig (Lavender & Wisteria theme). */
const LavenderMotif: React.FC<{ className: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 120"
    {...sharedSvgProps}
    style={{ color: 'var(--sf-accent-soft)' }}
    className={`pointer-events-none select-none ${className}`}
  >
    <path d="M108 10C92 34 80 64 74 112" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.21" />
    <ellipse cx="101" cy="19" rx="3.2" ry="5" transform="rotate(-24 101 19)" stroke="currentColor" strokeWidth="1" strokeOpacity="0.22" />
    <ellipse cx="107" cy="27" rx="3" ry="4.6" transform="rotate(28 107 27)" stroke="currentColor" strokeWidth="1" strokeOpacity="0.2" />
    <ellipse cx="94" cy="30" rx="3.2" ry="5" transform="rotate(-26 94 30)" stroke="currentColor" strokeWidth="1" strokeOpacity="0.2" />
    <ellipse cx="100" cy="40" rx="3" ry="4.6" transform="rotate(26 100 40)" stroke="currentColor" strokeWidth="1" strokeOpacity="0.18" />
    <ellipse cx="87" cy="44" rx="3.2" ry="5" transform="rotate(-24 87 44)" stroke="currentColor" strokeWidth="1" strokeOpacity="0.18" />
    <ellipse cx="93" cy="54" rx="3" ry="4.4" transform="rotate(24 93 54)" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.16" />
    <ellipse cx="82" cy="58" rx="3" ry="4.4" transform="rotate(-22 82 58)" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.15" />
    <path d="M77 84C68 78 60 77 54 81C61 86 69 87 77 84Z" stroke="currentColor" strokeWidth="1" strokeOpacity="0.16" />
    <path d="M84 14C66 36 52 62 46 98" stroke="currentColor" strokeWidth="1" strokeOpacity="0.14" />
    <ellipse cx="77" cy="23" rx="2.6" ry="4.2" transform="rotate(-28 77 23)" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.15" />
    <ellipse cx="70" cy="34" rx="2.6" ry="4.2" transform="rotate(-25 70 34)" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.14" />
    <ellipse cx="76" cy="41" rx="2.4" ry="4" transform="rotate(22 76 41)" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.13" />
  </svg>
);

/** Muted fine-line fern frond (Midnight Slate & Espresso dark themes). */
const FernMotif: React.FC<{ className: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 120"
    {...sharedSvgProps}
    style={{ color: 'var(--sf-accent)' }}
    className={`pointer-events-none select-none ${className}`}
  >
    <path d="M114 6C86 24 62 56 50 110" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.2" />
    <path d="M101 16C91 12 83 13 77 18" stroke="currentColor" strokeWidth="1" strokeOpacity="0.18" />
    <path d="M101 16C106 25 106 33 102 40" stroke="currentColor" strokeWidth="1" strokeOpacity="0.16" />
    <path d="M90 27C77 22 66 24 58 31" stroke="currentColor" strokeWidth="1" strokeOpacity="0.18" />
    <path d="M90 27C96 37 97 47 93 56" stroke="currentColor" strokeWidth="1" strokeOpacity="0.16" />
    <path d="M78 40C64 36 53 39 45 47" stroke="currentColor" strokeWidth="1" strokeOpacity="0.17" />
    <path d="M78 40C85 50 86 61 82 70" stroke="currentColor" strokeWidth="1" strokeOpacity="0.15" />
    <path d="M68 55C54 52 44 56 37 64" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.15" />
    <path d="M68 55C75 64 76 74 72 82" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.14" />
    <path d="M59 71C47 70 39 74 33 82" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.13" />
    <path d="M59 71C66 79 66 88 63 95" stroke="currentColor" strokeWidth="0.95" strokeOpacity="0.12" />
  </svg>
);

/**
 * Fine-line monochrome botanical & stationery corner decoration that adapts
 * automatically to the active [data-theme] attribute (or an explicit optional `theme` prop).
 */
export const CornerBotanicalAccent: React.FC<CornerBotanicalAccentProps> = ({ theme, className = '' }) => {
  if (theme === 'slate' || theme === 'espresso') {
    return <FernMotif className={className} />;
  }
  if (theme === 'palm') {
    return <PalmMotif className={className} />;
  }
  if (theme === 'coral' || theme === 'blush') {
    return <FloralMotif className={className} />;
  }
  if (theme === 'lavender') {
    return <LavenderMotif className={className} />;
  }
  if (theme === 'pastel') {
    return <PastelStationeryMotif className={className} />;
  }
  if (theme === 'mauve') {
    return <MauveMotif className={className} />;
  }
  if (theme === 'sage') {
    return <SageMotif className={className} />;
  }

  // Zero-prop mode: CSS switches visible motif strictly via [data-theme]
  return (
    <>
      <SageMotif className={`sf-motif sf-motif-sage ${className}`} />
      <PalmMotif className={`sf-motif sf-motif-palm ${className}`} />
      <FloralMotif className={`sf-motif sf-motif-floral ${className}`} />
      <LavenderMotif className={`sf-motif sf-motif-lavender ${className}`} />
      <PastelStationeryMotif className={`sf-motif sf-motif-pastel ${className}`} />
      <MauveMotif className={`sf-motif sf-motif-mauve ${className}`} />
      <FernMotif className={`sf-motif sf-motif-fern ${className}`} />
    </>
  );
};

/** Delicate centered leaf/petal section divider flanked by tapered hairlines. */
export const BotanicalDivider: React.FC<BotanicalDividerProps> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none select-none flex items-center gap-3 my-4 ${className}`}
    style={{ color: 'var(--sf-accent-soft)' }}
  >
    <span
      className="flex-1 h-px"
      style={{ background: 'linear-gradient(90deg, transparent, var(--sf-border))' }}
    />
    <svg viewBox="0 0 44 16" fill="none" strokeLinecap="round" strokeLinejoin="round" className="w-11 h-4 shrink-0">
      <path d="M22 2C26 4.5 27.5 8.5 22 14C16.5 8.5 18 4.5 22 2Z" stroke="currentColor" strokeWidth="1.05" strokeOpacity="0.45" />
      <path d="M22 5V12.5" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.32" />
      <path d="M8 8C11 5.5 14.5 5.5 17 8" stroke="currentColor" strokeWidth="1" strokeOpacity="0.35" />
      <path d="M36 8C33 5.5 29.5 5.5 27 8" stroke="currentColor" strokeWidth="1" strokeOpacity="0.35" />
    </svg>
    <span
      className="flex-1 h-px"
      style={{ background: 'linear-gradient(270deg, transparent, var(--sf-border))' }}
    />
  </div>
);

/** Clean metallic wire paperclip clipped to the top edge of sticky-note timetable cards. */
export const PaperclipBadge: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 18 28"
    fill="none"
    aria-hidden="true"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M12.5 8V20.5C12.5 23.26 10.26 25.5 7.5 25.5C4.74 25.5 2.5 23.26 2.5 20.5V6.5C2.5 4.29 4.29 2.5 6.5 2.5C8.71 2.5 10.5 4.29 10.5 6.5V19C10.5 20.66 9.16 22 7.5 22C5.84 22 4.5 20.66 4.5 19V8"
      stroke="#3F3E46"
      strokeWidth="2.4"
    />
    <path
      d="M12.5 8V20.5C12.5 23.26 10.26 25.5 7.5 25.5C4.74 25.5 2.5 23.26 2.5 20.5V6.5C2.5 4.29 4.29 2.5 6.5 2.5C8.71 2.5 10.5 4.29 10.5 6.5V19C10.5 20.66 9.16 22 7.5 22C5.84 22 4.5 20.66 4.5 19V8"
      stroke="#D4D4D8"
      strokeWidth="1.15"
    />
  </svg>
);

/** Crisp row of dark-outlined spiral-notebook holes along the top edge of paper cards. */
export const SpiralHolesBar: React.FC<{ count?: number; className?: string }> = ({ count = 5, className = '' }) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none select-none flex items-center justify-evenly gap-1.5 px-2 ${className}`}
  >
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{
          backgroundColor: 'var(--sf-hole-fill)',
          border: '1px solid var(--sf-paper-border)',
        }}
      />
    ))}
  </div>
);
