import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Database, Gauge, RefreshCw, Server, ShieldAlert } from 'lucide-react';
import { adminApi } from '../../api/admin.api.js';
import { Alert } from '../../components/common/Alert.jsx';
import { LoadingSpinner } from '../../components/common/LoadingSpinner.jsx';

const formatMs = (value) => value == null ? 'Unavailable' : `${Math.round(value)} ms`;
const formatBytes = (value) => value == null ? 'Unavailable' : `${(value / 1024 / 1024).toFixed(1)} MB`;

export const AdminMonitoringPage = () => {
  const [overview, setOverview] = useState(null);
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [overviewResponse, snapshotsResponse] = await Promise.all([
        adminApi.getMonitoring(),
        adminApi.getMonitoringSnapshots({ limit: 24 })
      ]);
      setOverview(overviewResponse.data.data.overview);
      setSnapshots(snapshotsResponse.data.data.snapshots);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load monitoring data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const updateAlert = async (id, status) => {
    try {
      await adminApi.updateMonitoringAlert(id, status);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to update alert');
    }
  };

  if (loading && !overview) return <LoadingSpinner label="Collecting verified monitoring data..." size="lg" />;
  const latest = overview?.latest;
  const healthClass = overview?.health === 'HEALTHY' ? 'text-emerald-600 bg-emerald-50' : overview?.health === 'CRITICAL' ? 'text-rose-600 bg-rose-50' : overview?.health === 'WARNING' ? 'text-amber-600 bg-amber-50' : 'text-slate-600 bg-slate-100';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2"><Activity className="text-emerald-600" /> System Intelligence</h1>
          <p className="text-sm text-slate-500">Deterministic telemetry and threshold alerts. No fabricated metrics are displayed.</p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"><RefreshCw className="w-4 h-4" /> Refresh</button>
      </div>
      {error && <Alert type="error" message={error} onClose={() => setError('')} />}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`rounded-2xl p-5 border border-transparent ${healthClass}`}><div className="text-xs uppercase font-bold tracking-wide">Overall health</div><div className="text-3xl font-black mt-2">{overview?.health || 'UNKNOWN'}</div><div className="text-xs mt-2">{overview?.healthReason || 'No verified health conclusion is available.'}</div></div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5"><div className="flex items-center gap-2 text-xs uppercase font-bold text-slate-400"><ShieldAlert className="w-4 h-4" /> Provider status</div><div className="text-xl font-black text-slate-900 mt-3">{overview?.provider?.configured ? 'Configured' : 'Not configured'}</div><div className="text-xs text-slate-500 mt-1">{overview?.provider?.configured ? overview.provider.model : 'LLM features remain unavailable'}</div></div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5"><div className="flex items-center gap-2 text-xs uppercase font-bold text-slate-400"><Database className="w-4 h-4" /> Last check</div><div className="text-sm font-bold text-slate-900 mt-3">{latest ? new Date(latest.capturedAt).toLocaleString() : 'No persisted check'}</div><div className="text-xs text-slate-500 mt-1">Coverage: {latest?.coverage || 'UNKNOWN'}</div></div>
      </div>
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <h2 className="font-extrabold text-slate-900 mb-2">Telemetry availability</h2>
        <p className="text-sm text-slate-600">{latest?.coverageReason || 'No persisted monitoring window is available.'}</p>
        <p className="text-xs text-slate-500 mt-2">Assistant requests use the same backend request instrumentation and are counted when they complete before snapshot collection. Monitoring endpoints are excluded to avoid self-counting.</p>
      </section>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          ['Requests', latest?.requestCount ?? null, 'latest window', Gauge],
          ['p95 latency', formatMs(latest?.latency?.p95Ms), 'latest window', Activity],
          ['5xx errors', latest?.serverErrorCount ?? null, 'latest window', AlertTriangle],
          ['Heap used', formatBytes(latest?.memory?.heapUsedBytes), 'process metric', Server]
        ].map(([label, value, detail, Icon]) => <div key={label} className="bg-white border border-slate-200 rounded-2xl p-5"><Icon className="w-5 h-5 text-indigo-500" /><div className="text-xs uppercase font-bold text-slate-400 mt-3">{label}</div><div className="text-2xl font-black text-slate-900 mt-1">{value ?? 'Unavailable'}</div><div className="text-xs text-slate-400 mt-1">{detail}</div></div>)}
      </div>
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <h2 className="font-extrabold text-slate-900 mb-4">Open alerts and recommendations</h2>
        {!overview?.alerts?.length ? <div className="text-sm text-slate-500 flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> No open alerts were recorded.</div> : <div className="space-y-3">{overview.alerts.map((alert) => <div key={alert._id} className="border border-slate-200 rounded-xl p-4"><div className="flex flex-col md:flex-row md:items-start justify-between gap-3"><div><div className="flex items-center gap-2"><span className={`text-[10px] font-black rounded px-2 py-1 ${alert.severity === 'CRITICAL' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>{alert.severity}</span><span className="font-bold text-slate-900">{alert.title}</span></div><p className="text-sm text-slate-600 mt-2">{alert.message}</p><p className="text-sm text-slate-700 mt-2"><strong>Recommendation:</strong> {alert.recommendation}</p><p className="text-xs text-slate-400 mt-2">Last seen {new Date(alert.lastSeenAt).toLocaleString()} · confidence {(alert.confidence * 100).toFixed(0)}%</p></div><div className="flex gap-2">{alert.status !== 'ACKNOWLEDGED' && <button onClick={() => updateAlert(alert._id, 'ACKNOWLEDGED')} className="text-xs font-bold rounded-lg border border-slate-200 px-2 py-1">Acknowledge</button>}<button onClick={() => updateAlert(alert._id, 'RESOLVED')} className="text-xs font-bold rounded-lg bg-slate-900 text-white px-2 py-1">Resolve</button></div></div></div>)}</div>}
      </section>
      <section className="bg-white border border-slate-200 rounded-2xl p-5"><h2 className="font-extrabold text-slate-900 mb-2">Capacity advisor</h2><div className="text-sm font-bold text-indigo-700">{overview?.capacityAdvisor?.conclusion || 'INSUFFICIENT_DATA'}</div><p className="text-sm text-slate-600 mt-2">{overview?.capacityAdvisor?.reasoning}</p><p className="text-xs text-slate-500 mt-2">{overview?.capacityAdvisor?.limitations}</p></section>
      <section className="bg-white border border-slate-200 rounded-2xl p-5"><h2 className="font-extrabold text-slate-900 mb-4">Recent monitoring windows</h2>{!snapshots.length ? <p className="text-sm text-slate-500">No monitoring snapshot has been persisted yet. The worker runs after the production server starts.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400 uppercase"><tr><th className="py-2">Captured</th><th>Requests</th><th>p95</th><th>5xx</th><th>Database</th></tr></thead><tbody className="divide-y divide-slate-100">{snapshots.map((snapshot) => <tr key={snapshot._id}><td className="py-2 text-slate-500">{new Date(snapshot.capturedAt).toLocaleString()}</td><td>{snapshot.requestCount}</td><td>{formatMs(snapshot.latency?.p95Ms)}</td><td>{snapshot.serverErrorCount}</td><td>{snapshot.database?.status}</td></tr>)}</tbody></table></div>}</section>
      {overview?.limitations?.length > 0 && <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4"><strong>Coverage limitations:</strong> {overview.limitations.join(' ')}</div>}
    </div>
  );
};
