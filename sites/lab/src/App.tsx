import { FaultPanel } from './components/FaultPanel.tsx';
import { RequestFeed } from './components/RequestFeed.tsx';
import { RequestTracker } from './components/RequestTracker.tsx';
import { SystemMap } from './components/SystemMap.tsx';
import { summarize } from './summary.ts';
import { useLab } from './useLab.ts';
import { useTracker } from './useTracker.ts';

export function App() {
  const lab = useLab();
  const visitorRequests = useTracker(lab.animate);
  const summary = summarize(lab.status);

  return (
    <main>
      <p className="product">Microservice Failure Lab</p>
      <div className="top">
        <div className="summary" data-tone={summary.tone} aria-live="polite">
          <h1>{summary.title}</h1>
          <p>{summary.detail}</p>
        </div>
        <FaultPanel services={lab.status?.services} onChange={lab.applyFault} />
      </div>
      <SystemMap status={lab.status} requests={lab.requests} pulses={lab.pulses} onSend={lab.sendTo} />
      <RequestTracker requests={visitorRequests} />
      <RequestFeed requests={lab.requests} traffic={lab.traffic} onToggleTraffic={() => lab.setTraffic((on) => !on)} />
    </main>
  );
}
