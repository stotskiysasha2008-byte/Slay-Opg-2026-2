import { Trophy } from 'lucide-react';
import { useState } from 'react';
import { sanitizeImageUrl } from '../lib/awardsLogic';

interface NominationImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
}

export function NominationImage({ src, alt, className = '' }: NominationImageProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeImageUrl(src);

  if (!safeSrc || failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center bg-gradient-to-br from-[#16161B] via-[#101014] to-[#09090B] text-[#D4AF37]/60 select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(212,175,55,0.12),transparent_65%)]" />
        <Trophy className="w-8 h-8 mb-2 relative z-10" strokeWidth={1.3} />
        <span className="text-xs tracking-wide text-[#A1A1AA] relative z-10 px-4 text-center line-clamp-1">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
