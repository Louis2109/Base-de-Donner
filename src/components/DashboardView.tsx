import {
  AlertCircle,
  ArrowRight,
  Building,
  Building2,
  Clock,
  Edit3,
  PlusSquare,
} from 'lucide-react';
import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AVAILABILITY_STATUSES,
  BRANCH_DEFINITIONS,
  type AuditLogRecord,
  type BuildingRecord,
  type EmployeeRecord,
  type NavSection,
  type PropertyRecord,
} from '../types/kpms';
import { formatDateFR, getPrimaryPriceDisplay, parseFRDate } from '../utils/format';
import { DriveImage } from './ui/DriveImage';
import { AvailabilityBadge, PublicationText } from './ui/StatusIndicator';

interface DashboardViewProps {
  biens: PropertyRecord[];
  immeubles: BuildingRecord[];
  historique: AuditLogRecord[];
  currentUser: EmployeeRecord;
  onNavigate: (section: NavSection) => void;
  onSelectProperty: (id: string) => void;
  onFilterByStatus?: (status: string) => void;
}

const CHART_COLORS = ['#75421F', '#43230F', '#A36A43', '#171717', '#858585', '#C29A77'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  biens,
  immeubles,
  historique,
  currentUser,
  onNavigate,
  onSelectProperty,
}) => {
  const stats = useMemo(() => {
    const total = biens.length;
    const disponibles = biens.filter((b) => b.STATUT === 'Disponible').length;
    const reserves = biens.filter((b) => b.STATUT === 'Réservé').length;
    const loues = biens.filter((b) => b.STATUT === 'Loué').length;
    const vendus = biens.filter((b) => b.STATUT === 'Vendu').length;
    const enValidation = biens.filter((b) => b.STATUT_PUBLICATION === 'En attente de validation').length;

    const byBranch = BRANCH_DEFINITIONS.map((br) => ({
      name: br.code,
      fullName: br.name,
      count: biens.filter((b) => b.BRANCHE === br.name).length,
    }));

    const catMap = new Map<string, number>();
    biens.forEach((b) => {
      catMap.set(b.CATEGORIE, (catMap.get(b.CATEGORIE) || 0) + 1);
    });
    const byCategory = Array.from(catMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);

    const byStatus = AVAILABILITY_STATUSES.map((st) => ({
      name: st,
      value: biens.filter((b) => b.STATUT === st).length,
    })).filter((s) => s.value > 0);

    const cityMap = new Map<string, number>();
    biens.forEach((b) => {
      const city = b.VILLE || 'Non précisée';
      cityMap.set(city, (cityMap.get(city) || 0) + 1);
    });
    const byCity = Array.from(cityMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const monthMap = new Map<string, { label: string; sortKey: number; count: number }>();
    biens.forEach((b) => {
      const d = parseFRDate(b.DATE_CREATION);
      if (!d) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      const existing = monthMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        monthMap.set(key, {
          label,
          sortKey: d.getFullYear() * 100 + (d.getMonth() + 1),
          count: 1,
        });
      }
    });
    const timeline = Array.from(monthMap.values()).sort((a, b) => a.sortKey - b.sortKey);

    const latestAdded = [...biens]
      .sort((a, b) => (parseFRDate(b.DATE_CREATION)?.getTime() || 0) - (parseFRDate(a.DATE_CREATION)?.getTime() || 0))
      .slice(0, 5);

    const latestUpdated = [...biens]
      .sort(
        (a, b) =>
          (parseFRDate(b.DERNIERE_MODIFICATION)?.getTime() || 0) -
          (parseFRDate(a.DERNIERE_MODIFICATION)?.getTime() || 0)
      )
      .slice(0, 5);

    const nowMs = Date.now();
    const needsAttention = biens
      .filter((b) => {
        const modDate = parseFRDate(b.DERNIERE_MODIFICATION);
        const stale = modDate ? nowMs - modDate.getTime() > 60 * 86400 * 1000 : false;
        return (
          b.STATUT_PUBLICATION === 'Brouillon' ||
          b.STATUT_PUBLICATION === 'En attente de validation' ||
          b.STATUT === 'En maintenance' ||
          !b.IMAGE_PRINCIPALE ||
          stale
        );
      })
      .slice(0, 5);

    return {
      total,
      disponibles,
      reserves,
      loues,
      vendus,
      enValidation,
      byBranch,
      byCategory,
      byStatus,
      byCity,
      timeline,
      latestAdded,
      latestUpdated,
      needsAttention,
    };
  }, [biens]);

  if (biens.length === 0) {
    return (
      <div className="space-y-6">
        <div className="overflow-hidden rounded-xl border border-[#EDE4DA] bg-white lg:grid lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col justify-center p-8 sm:p-10 lg:col-span-7">
            <p className="text-xs font-semibold tracking-wider text-[#75421F] uppercase">
              Base de données Google Sheets connectée
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-[#171717] [text-wrap:balance] sm:text-3xl">
              Votre répertoire immobilier KEDIMAX est prêt
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#858585]">
              Aucun bien n’est encore enregistré dans l’onglet <span className="font-mono text-xs text-[#171717]">BIENS</span>.
              Commencez par enregistrer votre premier bien ou immeuble : les dossiers Google Drive et identifiants
              uniques seront générés automatiquement.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {currentUser.ROLE !== 'COMMUNICATION' && (
                <button
                  type="button"
                  onClick={() => onNavigate('add-property')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#75421F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#43230F]"
                >
                  <PlusSquare className="h-4 w-4" />
                  <span>Enregistrer le premier bien</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('buildings')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-4 py-2.5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#EDE4DA]"
              >
                <Building className="h-4 w-4 text-[#75421F]" />
                <span>Gérer les immeubles ({immeubles.length})</span>
              </button>
            </div>
          </div>

          <div className="relative min-h-[240px] lg:col-span-5">
            <img
              src="/src/assets/images/kedimax_hero_architecture_1796040769373.jpg"
              alt="Patrimoine KEDIMAX"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BRANCH_DEFINITIONS.map((b) => (
            <div key={b.id} className="rounded-xl border border-[#EDE4DA] bg-white p-5">
              <p className="font-mono text-xs font-medium text-[#75421F]">KDX-{b.code}</p>
              <h3 className="mt-1 text-sm font-semibold text-[#171717]">{b.name}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#858585]">{b.description}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const kpiCards = [
    { label: 'Total des biens', value: stats.total },
    { label: 'Biens disponibles', value: stats.disponibles },
    { label: 'Biens réservés', value: stats.reserves },
    { label: 'Biens loués', value: stats.loues },
    { label: 'Biens vendus', value: stats.vendus },
    { label: 'Nombre d’immeubles', value: immeubles.length },
    { label: 'En attente de validation', value: stats.enValidation },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7">
        {kpiCards.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-[#EDE4DA] bg-white p-4">
            <p className="text-xs font-medium text-[#858585]">{kpi.label}</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#171717] tabular-nums">
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Distribution par branche</h2>
            <span className="text-xs text-[#858585] tabular-nums">{stats.total} biens</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byBranch} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE4DA" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#43230F' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#858585' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${value ?? 0} bien(s)`, 'Total']}
                  labelFormatter={(label) =>
                    stats.byBranch.find((b) => b.name === label)?.fullName || String(label)
                  }
                  contentStyle={{ borderRadius: 8, border: '1px solid #EDE4DA', fontSize: 12 }}
                />
                <Bar dataKey="count" fill="#75421F" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Répartition par statut</h2>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.byStatus}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {stats.byStatus.map((entry, idx) => (
                    <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => [`${value ?? 0} bien(s)`, 'Effectif']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #EDE4DA', fontSize: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
            {stats.byStatus.map((s, idx) => (
              <div key={s.name} className="flex items-center gap-1.5 text-[#171717]">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                />
                <span>{s.name}</span>
                <span className="font-mono text-[#858585] tabular-nums">({s.value})</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Distribution géographique</h2>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.byCity}
                layout="vertical"
                margin={{ top: 4, right: 12, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE4DA" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#858585' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={78} tick={{ fontSize: 11, fill: '#171717' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${value ?? 0} bien(s)`, 'Villes']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #EDE4DA', fontSize: 12 }}
                />
                <Bar dataKey="count" fill="#43230F" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Distribution par catégorie</h2>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.byCategory}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE4DA" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#858585' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 11, fill: '#171717' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${value ?? 0} bien(s)`, 'Catégorie']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #EDE4DA', fontSize: 12 }}
                />
                <Bar dataKey="count" fill="#A36A43" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Évolution des nouvelles inscriptions</h2>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.timeline} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE4DA" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#858585' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#858585' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${value ?? 0} inscription(s)`, 'Total']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #EDE4DA', fontSize: 12 }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#75421F"
                  strokeWidth={2}
                  fill="#EDE4DA"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Lists Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Derniers biens ajoutés */}
        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Derniers biens ajoutés</h2>
            <button
              type="button"
              onClick={() => onNavigate('properties')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#75421F] hover:text-[#43230F]"
            >
              <span>Voir tout</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-[#EDE4DA]">
            {stats.latestAdded.map((item) => {
              const price = getPrimaryPriceDisplay(item);
              return (
                <button
                  key={item.ID_BIEN}
                  type="button"
                  onClick={() => onSelectProperty(item.ID_BIEN)}
                  className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-[#F7F6F4]/70"
                >
                  <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-[#EDE4DA]">
                    <DriveImage src={item.IMAGE_PRINCIPALE} alt={item.NOM_BIEN} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-[#858585]">
                      <span className="font-mono text-[#75421F]">{item.REFERENCE}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.VILLE}</span>
                    </div>
                    <p className="truncate text-sm font-medium text-[#171717]">{item.NOM_BIEN}</p>
                    <p className="text-xs font-medium text-[#43230F] tabular-nums">{price.value}</p>
                  </div>
                  <AvailabilityBadge status={item.STATUT} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Biens nécessitant une mise à jour */}
        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#75421F]" />
              <h2 className="text-sm font-semibold text-[#171717]">Biens nécessitant une mise à jour</h2>
            </div>
            <span className="text-xs text-[#858585] tabular-nums">{stats.needsAttention.length} suivi(s)</span>
          </div>
          {stats.needsAttention.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#858585]">
              Tous les biens enregistrés sont complets et à jour.
            </p>
          ) : (
            <div className="divide-y divide-[#EDE4DA]">
              {stats.needsAttention.map((item) => {
                const reasons: string[] = [];
                if (!item.IMAGE_PRINCIPALE) reasons.push('Photo principale manquante');
                if (item.STATUT_PUBLICATION === 'En attente de validation') reasons.push('Validation requise');
                if (item.STATUT_PUBLICATION === 'Brouillon') reasons.push('Brouillon à finaliser');
                if (item.STATUT === 'En maintenance') reasons.push('En maintenance');
                return (
                  <button
                    key={item.ID_BIEN}
                    type="button"
                    onClick={() => onSelectProperty(item.ID_BIEN)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#F7F6F4]/70"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#171717]">
                        <span className="mr-2 font-mono text-xs text-[#75421F]">{item.REFERENCE}</span>
                        {item.NOM_BIEN}
                      </p>
                      <p className="mt-0.5 text-xs text-[#858585]">
                        {reasons.join(' · ') || 'Mise à jour recommandée (> 60 jours)'}
                      </p>
                    </div>
                    <PublicationText status={item.STATUT_PUBLICATION} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Dernières modifications */}
        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5">
          <div className="mb-4 flex items-center gap-2">
            <Edit3 className="h-4 w-4 text-[#75421F]" />
            <h2 className="text-sm font-semibold text-[#171717]">Dernières modifications</h2>
          </div>
          <div className="divide-y divide-[#EDE4DA]">
            {stats.latestUpdated.map((item) => (
              <button
                key={item.ID_BIEN}
                type="button"
                onClick={() => onSelectProperty(item.ID_BIEN)}
                className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#F7F6F4]/70"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#171717]">{item.NOM_BIEN}</p>
                  <p className="text-xs text-[#858585]">
                    {item.BRANCHE} · Responsable : {item.RESPONSABLE}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs text-[#858585] tabular-nums">
                  {formatDateFR(item.DERNIERE_MODIFICATION)}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Activités récentes */}
        <div className="rounded-xl border border-[#EDE4DA] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#75421F]" />
              <h2 className="text-sm font-semibold text-[#171717]">Activités récentes</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-[#75421F] hover:text-[#43230F]"
            >
              Historique complet
            </button>
          </div>
          {historique.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#858585]">Aucune activité enregistrée.</p>
          ) : (
            <div className="divide-y divide-[#EDE4DA]">
              {historique.slice(0, 6).map((log) => (
                <div key={log.LOG_ID} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#43230F]">{log.ACTION}</span>
                    <span className="font-mono text-[#858585] tabular-nums">{log.DATE_ACTION}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[#171717]">{log.DETAILS}</p>
                  <p className="text-[11px] text-[#858585]">{log.USER_EMAIL}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
