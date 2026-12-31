import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  HelpCircle,
} from 'lucide-react';

export function ValidationBadge({ status }) {
  if (status === 'VALID_FORMAT') {
    return (
      <span className="badge badge--valid">
        <CheckCircle2 size={13} aria-hidden="true" />
        Valid Format
      </span>
    );
  }
  if (status === 'INVALID_FORMAT') {
    return (
      <span className="badge badge--invalid">
        <AlertCircle size={13} aria-hidden="true" />
        Invalid Format
      </span>
    );
  }
  return (
    <span className="badge badge--warning">
      <HelpCircle size={13} aria-hidden="true" />
      Unknown Identifier
    </span>
  );
}

export function DatabaseBadge({ status, lookupSource, isFallback }) {
  if (status === 'FOUND') {
    if (isFallback || lookupSource === 'LOCAL_FALLBACK') {
      return (
        <span className="badge badge--warning" title="Loaded from local PostgreSQL fallback while API was unavailable">
          <Database size={13} aria-hidden="true" />
          Local Fallback
        </span>
      );
    }
    if (lookupSource === 'DATA_GOV_LIVE_API') {
      return (
        <span className="badge badge--found" title="Retrieved live from official data.gov.in API (not stored in DB)">
          <Cloud size={13} aria-hidden="true" />
          Live API Match
        </span>
      );
    }
    return (
      <span className="badge badge--found">
        <Database size={13} aria-hidden="true" />
        Found
      </span>
    );
  }
  if (status === 'API_ERROR') {
    return (
      <span className="badge badge--invalid">
        <AlertCircle size={13} aria-hidden="true" />
        API Unavailable
      </span>
    );
  }
  if (status === 'NOT_FOUND') {
    return (
      <span className="badge badge--not-found">
        <AlertTriangle size={13} aria-hidden="true" />
        Not Found
      </span>
    );
  }
  return <span className="badge badge--neutral">Not Checked</span>;
}

export function TypeBadge({ type }) {
  if (type === 'CIN' || type === 'LLPIN') {
    return <span className="badge badge--type">{type}</span>;
  }
  return <span className="badge badge--neutral">Unknown</span>;
}
