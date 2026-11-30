import { PropertyCategory, PropertyRecord } from '../types/kpms';

export function formatFCFA(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount) || amount <= 0) {
    return '—';
  }
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount))} FCFA`;
}

export function getPrimaryPriceDisplay(property: PropertyRecord): { label: string; value: string } {
  if (property.TYPE_TRANSACTION === 'Vente' && property.PRIX_VENTE) {
    return { label: 'Vente', value: formatFCFA(property.PRIX_VENTE) };
  }
  if (property.TYPE_TRANSACTION === 'Location courte durée' && property.PRIX_JOURNALIER) {
    return { label: 'Par nuit / jour', value: `${formatFCFA(property.PRIX_JOURNALIER)} / j` };
  }
  if (property.LOYER_MENSUEL) {
    return { label: 'Loyer mensuel', value: `${formatFCFA(property.LOYER_MENSUEL)} / mois` };
  }
  if (property.PRIX_VENTE) {
    return { label: 'Vente', value: formatFCFA(property.PRIX_VENTE) };
  }
  if (property.PRIX_JOURNALIER) {
    return { label: 'Journalier', value: `${formatFCFA(property.PRIX_JOURNALIER)} / j` };
  }
  return { label: 'Prix', value: 'Non renseigné' };
}

export function getEffectiveNumericPrice(property: PropertyRecord): number {
  return property.PRIX_VENTE || property.LOYER_MENSUEL || property.PRIX_JOURNALIER || 0;
}

export function formatDateFR(dateInput?: string | Date | null): string {
  if (!dateInput) return '—';
  if (typeof dateInput === 'string') {
    const ddmmyyyy = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(dateInput.trim());
    if (ddmmyyyy) {
      return `${ddmmyyyy[1]}/${ddmmyyyy[2]}/${ddmmyyyy[3]}`;
    }
  }
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTimeFR(dateInput?: string | Date | null): string {
  if (!dateInput) return '—';
  if (typeof dateInput === 'string' && /^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function todayFR(): string {
  return formatDateFR(new Date());
}

export function nowDateTimeFR(): string {
  return formatDateTimeFR(new Date());
}

export function parseFRDate(value?: string): Date | null {
  if (!value) return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(value.trim());
  if (m) {
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function getCategoryKind(category: PropertyCategory): 'land' | 'commercial' | 'furnished' | 'residential' {
  if (category === 'Terrain') return 'land';
  if (
    category === 'Boutique / Magasin' ||
    category === 'Bureau' ||
    category === 'Immeuble commercial' ||
    category === 'Entrepôt' ||
    category === 'Restaurant / Espace commercial'
  ) {
    return 'commercial';
  }
  if (
    category === 'Studio meublé' ||
    category === 'Appartement meublé' ||
    category === 'Hébergement courte durée' ||
    category === 'Hébergement moyenne durée' ||
    category === 'Appartement avec services'
  ) {
    return 'furnished';
  }
  return 'residential';
}

export const ALLOWED_MEDIA_LIMITS = {
  PHOTOS: {
    maxBytes: 10 * 1024 * 1024, // 10 Mo
    accept: ['image/jpeg', 'image/png', 'image/webp'],
    label: 'JPG, PNG, WebP (max 10 Mo)',
  },
  VIDEOS: {
    maxBytes: 25 * 1024 * 1024, // 25 Mo via proxy
    accept: ['video/mp4', 'video/quicktime', 'video/webm'],
    label: 'MP4, MOV, WebM (max 25 Mo)',
  },
  DOCUMENTS: {
    maxBytes: 15 * 1024 * 1024, // 15 Mo
    accept: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
    ],
    label: 'PDF, DOCX, JPG, PNG (max 15 Mo)',
  },
};

export function validateUploadFile(
  file: File,
  category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS'
): string | null {
  const rule = ALLOWED_MEDIA_LIMITS[category];
  if (!rule.accept.includes(file.type)) {
    return `Format non pris en charge pour ${file.name}. Formats acceptés : ${rule.label}.`;
  }
  if (file.size > rule.maxBytes) {
    const maxMb = Math.round(rule.maxBytes / (1024 * 1024));
    return `Le fichier ${file.name} dépasse la taille maximale autorisée (${maxMb} Mo).`;
  }
  return null;
}

export function exportPropertiesToCSV(properties: PropertyRecord[]): void {
  const headers = [
    'ID_BIEN',
    'REFERENCE',
    'NOM_BIEN',
    'BRANCHE',
    'CATEGORIE',
    'TYPE_TRANSACTION',
    'PAYS',
    'VILLE',
    'QUARTIER',
    'ADRESSE',
    'PRIX_VENTE',
    'LOYER_MENSUEL',
    'PRIX_JOURNALIER',
    'SUPERFICIE',
    'CHAMBRES',
    'SALLES_BAIN',
    'MEUBLE',
    'STATUT',
    'STATUT_PUBLICATION',
    'RESPONSABLE',
    'DATE_CREATION',
    'DERNIERE_MODIFICATION',
  ];

  const escapeCell = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };

  const rows = properties.map((p) =>
    [
      p.ID_BIEN,
      p.REFERENCE,
      p.NOM_BIEN,
      p.BRANCHE,
      p.CATEGORIE,
      p.TYPE_TRANSACTION,
      p.PAYS,
      p.VILLE,
      p.QUARTIER,
      p.ADRESSE,
      p.PRIX_VENTE ?? '',
      p.LOYER_MENSUEL ?? '',
      p.PRIX_JOURNALIER ?? '',
      p.SUPERFICIE ?? '',
      p.CHAMBRES ?? '',
      p.SALLES_BAIN ?? '',
      p.MEUBLE,
      p.STATUT,
      p.STATUT_PUBLICATION,
      p.RESPONSABLE,
      p.DATE_CREATION,
      p.DERNIERE_MODIFICATION,
    ]
      .map(escapeCell)
      .join(';')
  );

  const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `KEDIMAX_BIENS_${todayFR().replace(/\//g, '-')}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
