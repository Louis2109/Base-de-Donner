import { History, Search } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { AuditLogRecord } from '../types/kpms';

interface HistoryViewProps {
  historique: AuditLogRecord[];
}

const INITIAL_VISIBLE_COUNT = 50;

export const HistoryView: React.FC<HistoryViewProps> = ({ historique }) => {
  const [search, setSearch] = useState('');
  const [tableFilter, setTableFilter] = useState('');
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return historique.filter((log) => {
      if (tableFilter && log.TABLE_NAME !== tableFilter) return false;
      if (q) {
        const hay = `${log.LOG_ID} ${log.USER_EMAIL} ${log.ACTION} ${log.TABLE_NAME} ${log.RECORD_ID} ${log.DETAILS}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [historique, search, tableFilter]);

  const visibleLogs = showAll ? filtered : filtered.slice(0, INITIAL_VISIBLE_COUNT);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#75421F]" />
          <h2 className="text-base font-semibold text-[#171717]">Historique des actions</h2>
          <span className="rounded-md bg-[#EDE4DA]/70 px-2 py-0.5 font-mono text-xs text-[#43230F]">
            {filtered.length}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EDE4DA] bg-white p-4">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#858585]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par utilisateur, ID, action..."
            className="h-9 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] pr-3 pl-9 text-xs text-[#171717]"
          />
        </div>

        <select
          value={tableFilter}
          onChange={(e) => setTableFilter(e.target.value)}
          className="h-9 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-xs text-[#171717]"
        >
          <option value="">Toutes les tables</option>
          <option value="BIENS">BIENS</option>
          <option value="EMPLOYES">EMPLOYES</option>
          <option value="DRIVE">DRIVE</option>
          <option value="PARAMETRES">PARAMETRES</option>
          <option value="SYSTEME">SYSTEME</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#EDE4DA] bg-white px-6 py-12 text-center">
          <History className="h-8 w-8 text-[#858585]" />
          <p className="mt-3 text-sm font-medium text-[#171717]">Aucune entrée d’historique</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#EDE4DA] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#EDE4DA] bg-[#F7F6F4] text-xs font-semibold text-[#43230F]">
                  <th className="px-4 py-3">Date &amp; Heure</th>
                  <th className="px-4 py-3">Utilisateur</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Enregistrement</th>
                  <th className="px-4 py-3">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDE4DA]">
                {visibleLogs.map((log) => (
                  <tr key={log.LOG_ID} className="hover:bg-[#F7F6F4]/60">
                    <td className="px-4 py-2.5 font-mono text-xs text-[#858585] tabular-nums whitespace-nowrap">
                      {log.DATE_ACTION}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#171717]">{log.USER_EMAIL}</td>
                    <td className="px-4 py-2.5 text-xs font-semibold text-[#75421F] whitespace-nowrap">
                      {log.ACTION}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#858585]">{log.TABLE_NAME}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#171717]">{log.RECORD_ID}</td>
                    <td className="px-4 py-2.5 text-xs text-[#171717]">{log.DETAILS}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > INITIAL_VISIBLE_COUNT && !showAll && (
            <div className="border-t border-[#EDE4DA] bg-[#F7F6F4]/60 px-4 py-3 text-center">
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="text-xs font-medium text-[#75421F] hover:text-[#43230F]"
              >
                Afficher tout l’historique ({filtered.length} entrées)
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
