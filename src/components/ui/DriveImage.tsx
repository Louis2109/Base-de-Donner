import { Building2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { fetchDriveMediaObjectUrl } from '../../services/api';

interface DriveImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const DriveImage: React.FC<DriveImageProps> = ({
  src,
  alt,
  className = 'h-full w-full object-cover',
  fallbackLabel,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    if (!src) {
      setResolvedUrl(null);
      return;
    }

    // Local asset or direct data/blob URL
    if (src.startsWith('/') || src.startsWith('blob:') || src.startsWith('http://') || src.startsWith('https://')) {
      setResolvedUrl(src);
      return;
    }

    // Otherwise treat src as a Google Drive fileId
    setResolvedUrl(null);
    fetchDriveMediaObjectUrl(src)
      .then((objUrl) => {
        if (active) setResolvedUrl(objUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [src]);

  if (!src || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#EDE4DA]/80 via-[#F7F6F4] to-[#EDE4DA]/50 p-4 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#75421F]/15 bg-white/80 text-[#75421F]">
          <Building2 className="h-5 w-5" />
        </div>
        {fallbackLabel && (
          <span className="mt-2 max-w-[180px] truncate text-xs font-medium text-[#43230F]/75">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  if (!resolvedUrl) {
    return <div className="h-full w-full animate-pulse bg-[#EDE4DA]/50" />;
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
