import {
  Ban,
  Check,
  Clock,
  KeyRound,
  Tag,
  Wrench,
} from 'lucide-react';
import React from 'react';
import type { AvailabilityStatus, PublicationStatus } from '../../types/kpms';

const AVAILABILITY_STYLES: Record<
  AvailabilityStatus,
  { color: string; icon: React.ComponentType<{ className?: string }> }
> = {
  Disponible: { color: 'text-emerald-800 border-emerald-200 bg-emerald-50/70', icon: Check },
  Réservé: { color: 'text-amber-800 border-amber-200 bg-amber-50/70', icon: Clock },
  Loué: { color: 'text-[#75421F] border-[#75421F]/25 bg-[#EDE4DA]/65', icon: KeyRound },
  Vendu: { color: 'text-[#171717] border-[#171717]/20 bg-[#171717]/5', icon: Tag },
  Indisponible: { color: 'text-red-800 border-red-200 bg-red-50/70', icon: Ban },
  'En maintenance': { color: 'text-orange-800 border-orange-200 bg-orange-50/70', icon: Wrench },
};

export const AvailabilityBadge: React.FC<{ status: AvailabilityStatus }> = ({ status }) => {
  const cfg = AVAILABILITY_STYLES[status] || AVAILABILITY_STYLES.Disponible;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${cfg.color}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{status}</span>
    </span>
  );
};

const PUBLICATION_TEXT_COLOR: Record<PublicationStatus, string> = {
  Brouillon: 'text-[#858585]',
  'En préparation': 'text-amber-700',
  'En attente de validation': 'text-[#75421F]',
  Approuvé: 'text-emerald-700',
  Publié: 'text-emerald-800 font-semibold',
  Archivé: 'text-[#858585]',
};

export const PublicationText: React.FC<{ status: PublicationStatus }> = ({ status }) => {
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${PUBLICATION_TEXT_COLOR[status] || 'text-[#858585]'}`}>
      {status}
    </span>
  );
};
