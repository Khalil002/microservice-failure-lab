import type { RequestEntry } from '../useLab.ts';

const VISIBLE = 12;

interface Props {
  requests: RequestEntry[];
  traffic: boolean;
  onToggleTraffic: () => void;
}

export function RequestFeed({ requests, traffic, onToggleTraffic }: Props) {
  return (
    <section className="panel feed">
      <header>
        <h2>Automatic traffic</h2>
        <button type="button" onClick={onToggleTraffic}>{traffic ? 'Pause traffic' : 'Start traffic'}</button>
      </header>
      {requests.length === 0 ? (
        <p>No requests yet. Start the traffic or send one from the map.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Request</th><th>Service</th><th>Result</th><th className="num">Time</th></tr>
          </thead>
          <tbody>
            {requests.slice(0, VISIBLE).map(({ id, method, path, service, result }) => (
              <tr key={id} data-ok={result?.ok}>
                <td>{method} {path}</td>
                <td>{service}</td>
                <td className="result">
                  {!result ? 'Waiting' : result.ok ? result.status : `${result.status || 'No answer'}: ${result.error}`}
                </td>
                <td className="num">{result && `${result.ms} ms`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
