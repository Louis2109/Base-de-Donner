import {
  Building2,
  Download,
  Filter,
  LayoutGrid,
  PlusSquare,
  RotateCcw,
  Search,
  Table as TableIcon,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  AVAILABILITY_STATUSES,
  BRANCH_DEFINITIONS,
  PUBLICATION_STATUSES,
  TRANSACTION_TYPES,
  type BranchName,
  type EmployeeRecord,
  type PropertyRecord,
} from '../types/kpms';
import {
  exportPropertiesToCSV,
  formatDateFR,
  getEffectiveNumericPrice,
  getPrimaryPriceDisplay,
} from '../utils/format';
import { DriveImage } from './ui/DriveImage';
import { AvailabilityBadge, PublicationText } from './ui/StatusIndicator';

interface PropertiesViewProps {
  biens: PropertyRecord[];
  currentUser: EmployeeRecord;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  initialBranchFilter?: BranchName | '';
  onSelectProperty: (id: string) => void;
  onAddProperty: () => void;
}

type SortKey = 'recent' | 'price_asc' | 'price_desc' | 'area_desc' | 'reference';

export const PropertiesView: React.FC<PropertiesViewProps> = ({
  biens,
  currentUser,
  searchQuery,
  onSearchChange,
  initialBranchFilter = '',
  onSelectProperty,
  onAddProperty,
}) => {
  const [viewMode, setViewMode] = useState<'gallery' | 'table'>('gallery');
  const [showFilters, setShowFilters] = useState(false);

  const [branchFilter, setBranchFilter] = useState<string>(initialBranchFilter);
  const [cityFilter, setCityFilter] = useState<string>('');
  const [neighborhoodFilter, setNeighborhoodFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [pubFilter, setPubFilter] = useState<string>('');
  const [txFilter, setTxFilter] = useState<string>('');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('recent');

  const uniqueCities = useMemo(
    () => Array.from(new Set(biens.map((b) => b.VILLE).filter(Boolean))).sort(),
    [biens]
  );
  const uniqueNeighborhoods = useMemo(
    () => Array.from(new Set(biens.map((b) => b.QUARTIER).filter(Boolean))).sort(),
    [biens]
  );
  const uniqueCategories = useMemo(
    () => Array.from(new Set(biens.map((b) => b.CATEGORIE).filter(Boolean))).sort(),
    [biens]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const min = minPrice ? Number(minPrice) : null;
    const max = maxPrice ? Number(maxPrice) : null;

    const list = biens.filter((p) => {
      if (q) {
        const hay = [
          p.ID_BIEN,
          p.REFERENCE,
          p.NOM_BIEN,
          p.BRANCHE,
          p.VILLE,
          p.QUARTIER,
          p.CATEGORIE,
          p.ADRESSE,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (branchFilter && p.BRANCHE !== branchFilter) return false;
      if (cityFilter && p.VILLE !== cityFilter) return false;
      if (neighborhoodFilter && p.QUARTIER !== neighborhoodFilter) return false;
      if (categoryFilter && p.CATEGORIE !== categoryFilter) return false;
      if (statusFilter && p.STATUT !== statusFilter) return false;
      if (pubFilter && p.STATUT_PUBLICATION !== pubFilter) return false;
      if (txFilter && p.TYPE_TRANSACTION !== txFilter) return false;
      if (min !== null || max !== null) {
        const price = getEffectiveNumericPrice(p);
        if (min !== null && price < min) return false;
        if (max !== null && price > max) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'price_asc') return getEffectiveNumericPrice(a) - getEffectiveNumericPrice(b);
      if (sortKey === 'price_desc') return getEffectiveNumericPrice(b) - getEffectiveNumericPrice(a);
      if (sortKey === 'area_desc') return (b.SUPERFICIE || 0) - (a.SUPERFICIE || 0);
      if (sortKey === 'reference') return a.REFERENCE.localeCompare(b.REFERENCE);
      return b.ID_BIEN.localeCompare(a.ID_BIEN);
    });
  }, [
    biens,
    searchQuery,
    branchFilter,
    cityFilter,
    neighborhoodFilter,
    categoryFilter,
    statusFilter,
    pubFilter,
    txFilter,
    minPrice,
    maxPrice,
    sortKey,
  ]);

  const activeFilterCount = [
    branchFilter,
    cityFilter,
    neighborhoodFilter,
    categoryFilter,
    statusFilter,
    pubFilter,
    txFilter,
    minPrice,
    maxPrice,
  ].filter(Boolean).length;

  const resetFilters = () => {
    onSearchChange('');
    setBranchFilter('');
    setCityFilter('');
    setNeighborhoodFilter('');
    setCategoryFilter('');
    setStatusFilter('');
    setPubFilter('');
    setTxFilter('');
    setMinPrice('');
    setMaxPrice('');
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-xl border border-[#EDE4DA] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-[240px] flex-1 items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#858585]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Référence, nom, ville, quartier, catégorie..."
                className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] pr-3 pl-9 text-sm text-[#171717] placeholder:text-[#858585] focus:border-[#75421F] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showFilters || activeFilterCount > 0
                  ? 'border-[#75421F] bg-[#EDE4DA]/55 text-[#43230F]'
                  : 'border-[#EDE4DA] bg-white text-[#171717] hover:bg-[#F7F6F4]'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              <span>Filtres{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            {(activeFilterCount > 0 || searchQuery) && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#858585] hover:bg-[#F7F6F4] hover:text-[#171717] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Réinitialiser</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="h-10 rounded-lg border border-[#EDE4DA] bg-white px-3 text-xs font-medium text-[#171717] focus:border-[#75421F] focus:outline-none"
              aria-label="Trier les biens"
            >
              <option value="recent">Tri : Plus récents</option>
              <option value="price_asc">Prix croissant (FCFA)</option>
              <option value="price_desc">Prix décroissant (FCFA)</option>
              <option value="area_desc">Superficie décroissante</option>
              <option value="reference">Référence (A-Z)</option>
            </select>

            <button
              type="button"
              onClick={() => exportPropertiesToCSV(filtered)}
              disabled={filtered.length === 0}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#EDE4DA] bg-white px-3.5 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F7F6F4] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Exporter CSV</span>
            </button>

            <div className="flex items-center rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-1">
              <button
                type="button"
                onClick={() => setViewMode('gallery')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'gallery' ? 'bg-white text-[#171717] shadow-sm' : 'text-[#858585] hover:text-[#171717]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Galerie</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'table' ? 'bg-white text-[#171717] shadow-sm' : 'text-[#858585] hover:text-[#171717]'
                }`}
              >
                <TableIcon className="h-3.5 w-3.5" />
                <span>Tableau</span>
              </button>
            </div>
          </div>
        </div>

        {/* Advanced Multi-Filter Drawer */}
        {showFilters && (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#EDE4DA] pt-4 sm:grid-cols-2 lg:grid-cols-5">
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
            >
              <option value="">Toutes les branches</option>
              {BRANCH_DEFINITIONS.map((b) => (
                <option key={b.id} value={b.name}>{b.name}</option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
            >
              <option value="">Toutes les catégories</option>
              {uniqueCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
            >
              <option value="">Toutes les villes</option>
              {uniqueCities.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={neighborhoodFilter}
              onChange={(e) => setNeighborhoodFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
            >
              <option value="">Tous les quartiers</option>
              {uniqueNeighborhoods.map((q) => (
                <option key={q} value={q}>{q}</option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
            >
              <option value="">Toutes disponibilités</option>
              {AVAILABILITY_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={pubFilter}
              onChange={(e) => setPubFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
            >
              <option value="">Tous statuts de publication</option>
              {PUBLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={txFilter}
              onChange={(e) => setTxFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
            >
              <option value="">Toutes transactions</option>
              {TRANSACTION_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>

            <input
              type="number"
              min={0}
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Prix min (FCFA)"
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] placeholder:text-[#858585] focus:border-[#75421F] focus:bg-white focus:outline-none"
            />

            <input
              type="number"
              min={0}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Prix max (FCFA)"
              className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717] placeholder:text-[#858585] focus:border-[#75421F] focus:bg-white focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-[#858585]">
        <span className="tabular-nums">
          {filtered.length} bien{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''} sur {biens.length}
        </span>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#EDE4DA] bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EDE4DA]/60 text-[#75421F]">
            <Building2 className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#171717]">Aucun bien trouvé</h3>
          <p className="mt-1.5 max-w-md text-sm text-[#858585]">
            {biens.length === 0
              ? 'Votre inventaire est actuellement vide. Enregistrez votre premier bien immobilier pour alimenter la base Google Sheets.'
              : 'Aucun bien ne correspond aux critères de recherche ou filtres sélectionnés.'}
          </p>
          <div className="mt-5 flex items-center gap-3">
            {biens.length > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-[#EDE4DA] bg-white px-4 py-2 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4]"
              >
                Effacer les filtres
              </button>
            )}
            {currentUser.ROLE !== 'COMMUNICATION' && (
              <button
                type="button"
                onClick={onAddProperty}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
              >
                <PlusSquare className="h-3.5 w-3.5" />
                <span>Ajouter un bien</span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'gallery' ? (
        /* Gallery View */
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item) => {
            const price = getPrimaryPriceDisplay(item);
            return (
              <button
                key={item.ID_BIEN}
                type="button"
                onClick={() => onSelectProperty(item.ID_BIEN)}
                className="group flex flex-col overflow-hidden rounded-xl border border-[#EDE4DA] bg-white text-left transition-all duration-150 hover:border-[#75421F]/45 hover:shadow-sm"
              >
                <div className="aspect-[4/3] w-full overflow-hidden border-b border-[#EDE4DA] bg-[#F7F6F4]">
                  <DriveImage
                    src={item.IMAGE_PRINCIPALE}
                    alt={item.NOM_BIEN}
                    fallbackLabel={item.CATEGORIE}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#858585]">
                      <span className="font-mono font-medium text-[#75421F]">{item.REFERENCE}</span>
                      <span className="truncate">{item.BRANCHE.replace('KEDIMAX ', '')}</span>
                    </div>
                    <h3 className="mt-1.5 line-clamp-1 text-base font-semibold text-[#171717] group-hover:text-[#75421F]">
                      {item.NOM_BIEN}
                    </h3>
                    <p className="mt-1 truncate text-xs text-[#858585]">
                      {item.VILLE}
                      {item.QUARTIER ? ` · ${item.QUARTIER}` : ''}
                      {item.SUPERFICIE ? ` · ${item.SUPERFICIE} m²` : ''}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EDE4DA] pt-3">
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#858585]">{price.label}</p>
                      <p className="truncate font-mono text-sm font-semibold text-[#171717] tabular-nums">
                        {price.value}
                      </p>
                    </div>
                    <AvailabilityBadge status={item.STATUT} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="overflow-hidden rounded-xl border border-[#EDE4DA] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#EDE4DA] bg-[#F7F6F4] text-xs font-semibold text-[#43230F]">
                  <th className="px-4 py-3">Référence</th>
                  <th className="px-4 py-3">Bien</th>
                  <th className="px-4 py-3">Branche</th>
                  <th className="px-4 py-3">Localisation</th>
                  <th className="px-4 py-3 text-right">Prix (FCFA)</th>
                  <th className="px-4 py-3 text-right">Surface</th>
                  <th className="px-4 py-3">Disponibilité</th>
                  <th className="px-4 py-3">Publication</th>
                  <th className="px-4 py-3">Mise à jour</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDE4DA]">
                {filtered.map((item) => {
                  const price = getPrimaryPriceDisplay(item);
                  return (
                    <tr
                      key={item.ID_BIEN}
                      onClick={() => onSelectProperty(item.ID_BIEN)}
                      className="cursor-pointer transition-colors hover:bg-[#F7F6F4]/80"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-medium text-[#75421F] whitespace-nowrap">
                        {item.REFERENCE}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#171717]">{item.NOM_BIEN}</p>
                        <p className="text-xs text-[#858585]">{item.CATEGORIE}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#171717] whitespace-nowrap">
                        {item.BRANCHE.replace('KEDIMAX ', '')}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#858585] whitespace-nowrap">
                        {item.VILLE}
                        {item.QUARTIER ? ` · ${item.QUARTIER}` : ''}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#171717] tabular-nums whitespace-nowrap">
                        {price.value}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#858585] tabular-nums whitespace-nowrap">
                        {item.SUPERFICIE ? `${item.SUPERFICIE} m²` : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <AvailabilityBadge status={item.STATUT} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <PublicationText status={item.STATUT_PUBLICATION} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#858585] tabular-nums whitespace-nowrap">
                        {formatDateFR(item.DERNIERE_MODIFICATION)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
