import { Loader2 } from 'lucide-react';

export default function LoadingSpinner({ label = 'Validating identifiers and checking local database...' }) {
  return (
    <div className="panel-card loading-state" role="status" aria-live="polite">
      <Loader2 size={28} className="spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
