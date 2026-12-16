import React from 'react';

export const FIJIHAPS_LOGO_SRC = '/assets/aistudio/1._Fijihaps_logo_final_9b265396.png';

interface BrandLogoProps {
  variant?: 'header' | 'footer' | 'compact';
  className?: string;
}

/**
 * Renders the official fijihaps.com logo ("Discover the real Fijian experience" + gradient wordmark)
 * using calibrated framing around its 1344x756 source canvas so every letter and tagline stays crisp and unclipped.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'header',
  className = '',
}) => {
  if (variant === 'footer') {
    return (
      <span
        className={`inline-flex items-center justify-center bg-white rounded-xl px-3.5 py-2 shadow-sm border border-white/85 shrink-0 ${className}`}
      >
        <span className="block w-[180px] h-[37px] overflow-hidden relative">
          <img
            src={FIJIHAPS_LOGO_SRC}
            alt="fijihaps.com — Discover the real Fijian experience"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-[50%_49%] scale-[1.29] select-none pointer-events-none"
          />
        </span>
      </span>
    );
  }

  if (variant === 'compact') {
    return (
      <span className={`inline-block w-[150px] h-[31px] overflow-hidden relative shrink-0 ${className}`}>
        <img
          src={FIJIHAPS_LOGO_SRC}
          alt="fijihaps.com — Discover the real Fijian experience"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-[50%_49%] scale-[1.28] mix-blend-multiply select-none pointer-events-none"
        />
      </span>
    );
  }

  return (
    <span className={`inline-block w-[116px] min-[400px]:w-[136px] sm:w-[225px] h-[24px] min-[400px]:h-[28px] sm:h-[46px] overflow-hidden relative shrink-0 ${className}`}>
      <img
        src={FIJIHAPS_LOGO_SRC}
        alt="fijihaps.com — Discover the real Fijian experience"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover object-[50%_49%] scale-[1.28] sm:scale-[1.30] mix-blend-multiply select-none pointer-events-none"
      />
    </span>
  );
};
