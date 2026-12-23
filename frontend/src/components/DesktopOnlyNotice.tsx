import { MonitorDown } from 'lucide-react';

/** Explains, in place, why a desktop-only feature is missing from the web version. */
export function DesktopOnlyNotice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="note" className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
      <MonitorDown className="mt-0.5 h-5 w-5 flex-shrink-0 text-blue-600" aria-hidden="true" />
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1">{children}</p>
      </div>
    </div>
  );
}
