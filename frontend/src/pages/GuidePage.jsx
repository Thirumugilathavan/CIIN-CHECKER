import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Info, Layers, ShieldAlert } from 'lucide-react';

const CIN_SEGMENTS = [
  {
    pos: 'Position 1',
    example: 'L',
    meaning: 'Listing Status',
    detail: 'L = Listed on a recognized stock exchange, U = Unlisted company.',
  },
  {
    pos: 'Positions 2–6',
    example: '17110',
    meaning: 'NIC Industry Code',
    detail: '5-digit National Industrial Classification code describing primary economic activity.',
  },
  {
    pos: 'Positions 7–8',
    example: 'MH',
    meaning: 'State / ROC Jurisdiction',
    detail: 'Two-letter code for the state or Union Territory Registrar of Companies office.',
  },
  {
    pos: 'Positions 9–12',
    example: '1973',
    meaning: 'Incorporation Year',
    detail: '4-digit calendar year of incorporation.',
  },
  {
    pos: 'Positions 13–15',
    example: 'PLC',
    meaning: 'Company Category / Type',
    detail: 'e.g., PLC (Public Limited), PTC (Private Limited), OPC (One Person Company), FTC (Foreign Company).',
  },
  {
    pos: 'Positions 16–21',
    example: '019786',
    meaning: 'ROC Registration Number',
    detail: '6-digit sequential registration number assigned by the Registrar of Companies.',
  },
];

export default function GuidePage() {
  return (
    <div className="guide-page">
      <section className="hero-section">
        <h1 className="hero-title" style={{ fontSize: '1.85rem' }}>
          CIN &amp; LLPIN Format Guide
        </h1>
        <p className="hero-subtitle" style={{ margin: '0.45rem 0 0', textAlign: 'left' }}>
          Understand how Indian Corporate Identification Numbers (CIN) and LLP Identification
          Numbers (LLPIN) are structured, what each segment indicates, and how verification results
          should be interpreted.
        </p>
      </section>

      <section className="about-section">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <Building2 size={18} style={{ color: 'var(--brand-accent)' }} aria-hidden="true" />
          <h2 style={{ margin: 0 }}>Corporate Identification Number (CIN)</h2>
        </div>
        <p>
          A CIN is a unique 21-character alphanumeric identifier assigned by the Ministry of Corporate
          Affairs (MCA) to companies registered in India. Example:{' '}
          <code className="mono">L17110MH1973PLC019786</code>.
        </p>

        <div className="table-scroll">
          <table className="segment-table">
            <thead>
              <tr>
                <th>Segment</th>
                <th>Example</th>
                <th>Meaning</th>
                <th>Explanation</th>
              </tr>
            </thead>
            <tbody>
              {CIN_SEGMENTS.map((seg) => (
                <tr key={seg.pos}>
                  <td style={{ fontWeight: 600 }}>{seg.pos}</td>
                  <td className="mono">{seg.example}</td>
                  <td>{seg.meaning}</td>
                  <td>{seg.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="about-section">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <Layers size={18} style={{ color: 'var(--brand-accent)' }} aria-hidden="true" />
          <h2 style={{ margin: 0 }}>LLP Identification Number (LLPIN)</h2>
        </div>
        <p>
          An LLPIN is a 7-character alphanumeric code issued by the MCA to domestic Limited
          Liability Partnerships, typically presented as three letters followed by a hyphen and
          four digits (for example, <code className="mono">AAA-1234</code> or{' '}
          <code className="mono">AAY-4691</code>). Hyphens are presentation separators and inputs
          with or without hyphens are accepted.
        </p>
        <p>
          Unlike a CIN, an LLPIN is strictly sequential and does <strong>not</strong> encode listing
          status, state code, incorporation year, or business classification in its characters.
        </p>
      </section>

      <section className="about-section">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <ShieldAlert size={18} style={{ color: 'var(--status-warning)' }} aria-hidden="true" />
          <h2 style={{ margin: 0 }}>Understanding Verification Results &amp; Data Scope</h2>
        </div>

        <div className="alert-box alert-box--info" style={{ marginBottom: '0.9rem' }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>
            <strong>Format validity vs. active registration:</strong> Passing a structural format check
            only confirms that characters follow official CIN or LLPIN syntax. Always review the
            returned entity status and source details separately.
          </div>
        </div>

        <p>
          Company lookups query the official <code className="mono">data.gov.in</code> RoC Company
          Master Data resource, which carries historical coverage noted through 3 November 2023. If no
          matching record is returned for a newly incorporated or amended company, that does not mean
          the entity is unregistered.
        </p>
        <p>
          Because the MCA V3 portal does not provide a free public REST API for LLPs, LLPIN
          lookups query the available local archive of <strong>25,259 Tamil Nadu MCA LLP</strong>{' '}
          records. A <code className="mono">No match</code> result means the LLP was not present
          in the indexed Tamil Nadu snapshot; verify LLPs incorporated in other states directly on
          the official MCA V3 portal.
        </p>

        <div style={{ marginTop: '1rem' }}>
          <Link to="/" className="btn btn-primary">
            Verify an Identifier
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
