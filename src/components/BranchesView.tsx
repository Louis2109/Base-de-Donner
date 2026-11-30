import { ArrowRight } from 'lucide-react';
import React from 'react';
import { BRANCH_DEFINITIONS, type BranchName, type PropertyRecord } from '../types/kpms';

interface BranchesViewProps {
  biens: PropertyRecord[];
  onFilterByBranch: (branch: BranchName) => void;
}

export const BranchesView: React.FC<BranchesViewProps> = ({ biens, onFilterByBranch }) => {
  return (
    <div className="space-y-6">
      <p className="text-sm text-[#858585]">
        Chaque branche dispose de son propre préfixe d’identifiant unique et de son dossier racine dans Google Drive.
      </p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {BRANCH_DEFINITIONS.map((branch) => {
          const branchItems = biens.filter((b) => b.BRANCHE === branch.name);
          const total = branchItems.length;
          const disponibles = branchItems.filter((b) => b.STATUT === 'Disponible').length;
          const loues = branchItems.filter((b) => b.STATUT === 'Loué').length;
          const vendus = branchItems.filter((b) => b.STATUT === 'Vendu').length;

          return (
            <div
              key={branch.id}
              className="overflow-hidden rounded-xl border border-[#EDE4DA] bg-white"
            >
              <div className="aspect-[16/9] w-full overflow-hidden border-b border-[#EDE4DA]">
                <img
                  src={branch.coverImage}
                  alt={branch.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#75421F]">
                    CODE : {branch.code} · Préfixe KDX-{branch.code}-XXXX
                  </span>
                  <span className="font-mono text-xs text-[#858585]">{branch.driveFolderName}</span>
                </div>

                <h2 className="mt-2 text-lg font-semibold text-[#171717]">{branch.name}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#858585]">{branch.description}</p>

                <div className="mt-5 grid grid-cols-4 gap-3 border-t border-[#EDE4DA] pt-4">
                  <div>
                    <p className="text-xs text-[#858585]">Total</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold text-[#171717] tabular-nums">{total}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#858585]">Disponibles</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                      {disponibles}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#858585]">Loués</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold text-[#75421F] tabular-nums">{loues}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#858585]">Vendus</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold text-[#171717] tabular-nums">{vendus}</p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-[#EDE4DA] pt-4">
                  <p className="truncate text-xs text-[#858585]">
                    {branch.categories.join(' · ')}
                  </p>
                  <button
                    type="button"
                    onClick={() => onFilterByBranch(branch.name)}
                    className="ml-4 inline-flex items-center gap-1.5 rounded-lg bg-[#75421F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#43230F] whitespace-nowrap shrink-0"
                  >
                    <span>Voir les biens</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
