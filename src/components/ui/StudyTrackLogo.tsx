import React from 'react';
import logoSrc from '../../assets/studytrack-logo.png';

interface StudyTrackLogoProps {
  size?: number;
  className?: string;
  alt?: string;
}

/**
 * Single centralized official StudyTrack logo component (minimalist white graduation cap on black).
 * Preserves aspect ratio strictly without distortion, extra colors, or decorative effects.
 */
export const StudyTrackLogo: React.FC<StudyTrackLogoProps> = ({
  size = 28,
  className = '',
  alt = 'StudyTrack',
}) => (
  <img
    src={logoSrc}
    alt={alt}
    width={size}
    height={size}
    className={`object-contain rounded-lg shrink-0 select-none ${className}`}
    style={{ width: size, height: size }}
    draggable={false}
  />
);
