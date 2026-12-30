import { AlertCircle, AlertTriangle, CheckCircle2, Database, HelpCircle } from 'lucide-react';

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

export function DatabaseBadge({ status }) {
  if (status === 'FOUND') {
    return (
      <span className="badge badge--found">
        <Database size={13} aria-hidden="true" />
        Found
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
