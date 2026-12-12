import { UAE_DEFAULTS } from "@flowpilot/shared-types";
import { useGetHealthQuery } from "./store/api";

export function App() {
  const { data, isLoading, isError } = useGetHealthQuery();

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-6 px-6 py-12">
      <header className="space-y-2">
        <span className="inline-block rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300">
          UAE AC Maintenance Operations Copilot
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-white">FlowPilot AI</h1>
        <p className="text-slate-400">
          Multi-tenant knowledge base, grounded RAG assistant, and human-approved service dispatch.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-300">Regional Defaults</h2>
          <dl className="mt-3 space-y-1 text-sm text-slate-400">
            <div>
              Currency: <span className="font-mono text-slate-100">{UAE_DEFAULTS.currency}</span>
            </div>
            <div>
              Timezone: <span className="font-mono text-slate-100">{UAE_DEFAULTS.timezone}</span>
            </div>
            <div>
              Market: <span className="font-mono text-slate-100">{UAE_DEFAULTS.emirate}</span>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-300">Backend API Status</h2>
          <div className="mt-3 text-sm">
            {isLoading && <span className="text-slate-400">Checking API health...</span>}
            {isError && (
              <span className="text-amber-400">
                API offline (start services/api or docker compose up)
              </span>
            )}
            {data && (
              <span className="text-emerald-400">
                Connected ({data.service} — {data.status})
              </span>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

export default App;
