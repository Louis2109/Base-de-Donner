import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import React from 'react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2.5 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-[#EDE4DA] bg-white p-4 shadow-lg transition-all duration-200"
          role="status"
        >
          <div className="mt-0.5 shrink-0">
            {t.type === 'success' && <CheckCircle2 className="h-5 w-5 text-emerald-700" />}
            {t.type === 'error' && <AlertCircle className="h-5 w-5 text-red-700" />}
            {t.type === 'info' && <Info className="h-5 w-5 text-[#75421F]" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#171717]">{t.title}</p>
            {t.message && <p className="mt-0.5 text-xs text-[#858585]">{t.message}</p>}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="rounded-md p-1 text-[#858585] hover:bg-[#F7F6F4] hover:text-[#171717]"
            aria-label="Fermer la notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
};
