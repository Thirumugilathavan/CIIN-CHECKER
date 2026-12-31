export default function About() {
  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.75rem', fontWeight: 700 }}>
          About CIN &amp; LLPIN Validation &amp; Datasets
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          Specification rules, official data integration sources, and verification boundaries.
        </p>
      </div>

      <section className="about-section">
        <h2>What is a CIN (Corporate Identification Number)?</h2>
        <p>
          A Corporate Identification Number (CIN) is a 21-character alphanumeric identifier assigned by
          the Registrar of Companies (ROC) under India&apos;s Ministry of Corporate Affairs (MCA) to
          companies incorporated under the Companies Act. Example:{' '}
          <code className="mono">L17110MH1973PLC019786</code>.
        </p>

        <table className="segment-table">
          <thead>
            <tr>
              <th>Positions</th>
              <th>Length</th>
              <th>Segment</th>
              <th>Meaning</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="mono">1</td>
              <td>1</td>
              <td>Listing Indicator</td>
              <td>
                <code className="mono">L</code> (Listed) or <code className="mono">U</code> (Unlisted)
              </td>
            </tr>
            <tr>
              <td className="mono">2–6</td>
              <td>5</td>
              <td>Industry Code</td>
              <td>5-digit National Industrial Classification (NIC-2004 / NIC-2008) code</td>
            </tr>
            <tr>
              <td className="mono">7–8</td>
              <td>2</td>
              <td>State / ROC Code</td>
              <td>2-letter Indian State or UT ROC code (including preserved legacy codes like OR, UR, DD, TG)</td>
            </tr>
            <tr>
              <td className="mono">9–12</td>
              <td>4</td>
              <td>Incorporation Year</td>
              <td>4-digit registration year (validated against 1850–present bounds)</td>
            </tr>
            <tr>
              <td className="mono">13–15</td>
              <td>3</td>
              <td>Company Category</td>
              <td>
                3-letter ownership/class code (e.g., <code className="mono">PLC</code>,{' '}
                <code className="mono">PTC</code>, <code className="mono">OPC</code>,{' '}
                <code className="mono">NPL</code>, <code className="mono">GOI</code>,{' '}
                <code className="mono">SGC</code>, <code className="mono">FTC</code>). Unknown 3-letter codes emit
                a warning rather than failing validation.
              </td>
            </tr>
            <tr>
              <td className="mono">16–21</td>
              <td>6</td>
              <td>Registration Number</td>
              <td>6-digit sequential ROC registration number</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="about-section">
        <h2>What is an LLPIN (LLP Identification Number)?</h2>
        <p>
          A Limited Liability Partnership Identification Number (LLPIN) is issued by the MCA to LLPs
          registered under the Limited Liability Partnership Act, 2008. On MCA Certificates of
          Incorporation and Master Data, domestic LLPINs follow the canonical{' '}
          <code className="mono">AAA-1234</code> pattern (3 uppercase alphabetic letters, hyphen, 4
          numeric digits).
        </p>
        <p>
          Unlike a CIN, an LLPIN is purely sequential and <strong>does not encode</strong> listing
          status, state jurisdiction, incorporation year, or company type. This application keeps
          CIN and LLPIN validators strictly separate and never infers CIN metadata from an LLPIN.
        </p>
      </section>

      <section className="about-section">
        <h2>Official Data Sources &amp; Coverage Limitations</h2>
        <p>
          <strong>Company Master Data (data.gov.in):</strong> Controlled API imports fetch from the
          official RoC-wise Company Master Data resource on <code>api.data.gov.in</code>. Note that
          the source portal states baseline coverage up to 3 November 2023 alongside periodic dataset
          refreshes; counts in the dashboard reflect only the records imported into PostgreSQL.
        </p>
        <p>
          <strong>LLP Master Data (MCA CDM Portal):</strong> Official LLP Master Details on{' '}
          <code>mcacdm.nic.in/company-master-details</code> are gated behind an interactive CAPTCHA
          export form with no unauthenticated public API. Users can manually download official CSV/XLSX
          LLP exports and ingest them through the <strong>Datasets</strong> upload workflow.
        </p>
        <p>
          <strong>Format Validity vs. Legal Status:</strong> Passing structural validation confirms
          syntax only. Absent local records are reported as{' '}
          <em>&ldquo;No matching record found in the currently available dataset.&rdquo;</em> rather than
          claiming an entity does not exist.
        </p>
      </section>
    </div>
  );
}
