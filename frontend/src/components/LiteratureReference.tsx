import { useEffect, useMemo, useState } from 'react';
import { Atom, BookOpen, Check, Copy, ExternalLink, Search, ShieldCheck } from 'lucide-react';
import type { VerifiedReferencesData } from '../types/scientific';

export function LiteratureReference() {
  const [data, setData] = useState<VerifiedReferencesData | null>(null);
  const [query, setQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState<'all' | 'release' | 'nanocomposite'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const resp = await fetch(`${import.meta.env.BASE_URL}data/verified_references.json`);
        if (!resp.ok) throw new Error('Failed to load verified references.');
        const json = (await resp.json()) as VerifiedReferencesData;
        setData(json);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load reference data.');
      }
    })();
  }, []);

  const filteredPubs = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.publications.filter((p) => {
      const titleLow = p.title.toLowerCase();
      const isRelease =
        titleLow.includes('copper') ||
        titleLow.includes('intrauterine') ||
        titleLow.includes('levonorgestrel') ||
        titleLow.includes('controlled release');
      if (topicFilter === 'release' && !isRelease) return false;
      if (topicFilter === 'nanocomposite' && isRelease) return false;
      if (!q) return true;
      return (
        titleLow.includes(q) ||
        p.journal.toLowerCase().includes(q) ||
        p.doi.toLowerCase().includes(q) ||
        p.authors.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [data, query, topicFilter]);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  if (errorMsg) {
    return (
      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
          {errorMsg}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        Loading verified OpenAlex &amp; PubChem metadata...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 px-4 py-4 sm:px-6">
      {/* Researcher Header Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {data.researcher.display_name}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/60">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified OpenAlex Entity
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {data.researcher.institution} ·{' '}
              <a
                href={data.researcher.orcid}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-teal-700 hover:underline dark:text-teal-300"
              >
                ORCID {data.researcher.orcid.replace('https://orcid.org/', '')}
              </a>{' '}
              ·{' '}
              <a
                href={data.researcher.openalex_id}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-teal-700 hover:underline dark:text-teal-300"
              >
                OpenAlex {data.researcher.openalex_id.split('/').pop()}
              </a>
            </p>
          </div>
          <div className="flex gap-4 font-mono tabular-nums">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center dark:border-slate-800 dark:bg-slate-900">
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {data.researcher.works_count}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Works</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center dark:border-slate-800 dark:bg-slate-900">
              <div className="text-base font-semibold text-teal-700 dark:text-teal-300">
                {data.researcher.cited_by_count.toLocaleString()}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Citations</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Verified Publications */}
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Verified Key Publications ({filteredPubs.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter title, journal, DOI..."
                  className="w-48 rounded-md border border-slate-200 bg-slate-50 py-1 pl-8 pr-2.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div className="flex rounded-md bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'release', label: 'IUD / Release' },
                    { id: 'nanocomposite', label: 'NR / MoS₂' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTopicFilter(f.id)}
                    className={`rounded px-2 py-1 font-medium cursor-pointer ${
                      topicFilter === f.id
                        ? 'bg-white text-teal-700 shadow-2xs dark:bg-slate-900 dark:text-teal-300'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {filteredPubs.map((pub) => (
              <article
                key={pub.openalex_id}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100 sm:text-sm">
                    {pub.title}
                  </h3>
                  <span className="shrink-0 rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {pub.year}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                  {pub.authors.join(', ')}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {pub.journal}
                    {pub.volume ? ` · Vol. ${pub.volume}` : ''}
                    {pub.pages ? `, ${pub.pages}` : ''}
                  </span>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">
                      Citations: {pub.cited_by_count}
                    </span>
                    <a
                      href={pub.doi}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline dark:text-teal-300"
                    >
                      <span>{pub.doi.replace('https://doi.org/', '')}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Verified PubChem Reference Materials */}
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827] xl:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <Atom className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Verified Reference Chemicals (PubChem)
            </h2>
          </div>

          <div className="space-y-2.5">
            {data.chemicals.map((chem) => (
              <div
                key={chem.cid}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {chem.display_name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {chem.research_role}
                    </div>
                  </div>
                  <a
                    href={chem.pubchem_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-teal-600/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-teal-700 hover:bg-teal-600/20 dark:bg-teal-400/15 dark:text-teal-300"
                  >
                    CID {chem.cid}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                  <div>
                    <span className="text-slate-400">Formula: </span>
                    {chem.molecular_formula}
                  </div>
                  <div>
                    <span className="text-slate-400">MW: </span>
                    {chem.molecular_weight} g/mol
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 rounded bg-white px-2 py-1 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-950/60 dark:text-slate-400 dark:ring-slate-800">
                  <span className="truncate">
                    <strong className="text-slate-500">InChIKey:</strong> {chem.inchikey}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(`chem-${chem.cid}`, chem.canonical_smiles)}
                    title="Copy Canonical SMILES"
                    className="inline-flex shrink-0 items-center gap-1 text-teal-700 hover:underline dark:text-teal-300 cursor-pointer"
                  >
                    {copiedId === `chem-${chem.cid}` ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Copied SMILES</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>SMILES</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Bibliographic records verified via OpenAlex (see{' '}
            <a
              href="https://help.openalex.org/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              help.openalex.org
            </a>
            ). Chemical identifiers retrieved from PubChem PUG-REST (
            <a
              href="https://pubchem.ncbi.nlm.nih.gov/docs/citation-guidelines"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              citation guidelines
            </a>
            ).
          </p>
        </section>
      </div>
    </div>
  );
}
