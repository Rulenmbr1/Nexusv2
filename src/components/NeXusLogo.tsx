import React from 'react';
import nexusLogoUrl from '../assets/branding/nexus-logo.png';

interface NeXusLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  surface?: 'auto' | 'dark' | 'bare';
}

const SIZE_CLASSES: Record<NonNullable<NeXusLogoProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-md',
  sm: 'w-7 h-7 rounded-lg',
  md: 'w-10 h-10 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
  xl: 'w-20 h-20 rounded-2xl',
};

/**
 * Displays the official supplied NeXus application logo while strictly
 * preserving its original aspect ratio, colors, and crisp contrast across
 * light and dark themes.
 */
export const NeXusLogo: React.FC<NeXusLogoProps> = ({
  size = 'sm',
  className = '',
  surface = 'auto',
}) => {
  const surfaceClasses =
    surface === 'bare'
      ? ''
      : surface === 'dark'
        ? 'bg-[#0B0D14] ring-1 ring-white/15 shadow-sm'
        : 'bg-[#0B0D14] ring-1 ring-black/10 shadow-xs';

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 ${SIZE_CLASSES[size]} ${surfaceClasses} ${className}`}
    >
      <img
        src={nexusLogoUrl}
        alt="NeXus logo"
        draggable={false}
        className="w-full h-full object-contain select-none"
      />
    </span>
  );
};
