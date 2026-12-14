/**
 * HackathonsPage — the /hackathons landing destination.
 *
 * Lists all visible hackathons (hiding others' drafts), provides status filters
 * and search, and lets any signed-in user create a hackathon as its organizer.
 */

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Trophy,
  Plus,
  Users,
  FileCode2,
  RefreshCw,
  Loader2,
  ArrowRight,
  AlertCircle,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiClient, type HackathonSummary } from '../../api/client';
import { StatusBadge, RoleBadge, PrimaryButton } from './hackathonShared';
import { displayName, STATUS_META, inputClass } from './hackathonStyles';
import { CreateHackathonForm } from './CreateHackathonForm';
import { DevPersonaPicker } from './DevPersonaPicker';

type FilterKey = 'all' | 'active' | 'draft' | 'completed';

export function HackathonsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [hackathons, setHackathons] = useState<HackathonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(searchParams.get('create') === '1');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');

  // Keep modal synced when navigating to /hackathons?create=1 from the sidebar.
  useEffect(() => {
    if (searchParams.get('create') === '1') {
      setShowCreate(true);
    }
  }, [searchParams]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data = await apiClient.listHackathons();
      setHackathons(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load hackathons');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const closeCreate = () => {
    setShowCreate(false);
    if (searchParams.get('create')) {
      searchParams.delete('create');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const handleCreated = (hid: string) => {
    closeCreate();
    navigate(`/hackathons/${hid}`);
  };

  const liveCount = hackathons.filter(
    (h) => h.status !== 'completed' && h.status !== 'draft',
  ).length;
  const draftCount = hackathons.filter((h) => h.status === 'draft').length;
  const completedCount = hackathons.filter((h) => h.status === 'completed').length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return hackathons.filter((h) => {
      if (filter === 'active' && (h.status === 'draft' || h.status === 'completed')) return false;
      if (filter === 'draft' && h.status !== 'draft') return false;
      if (filter === 'completed' && h.status !== 'completed') return false;
      if (!q) return true;
      return (
        h.title.toLowerCase().includes(q) ||
        h.short_description.toLowerCase().includes(q) ||
        h.description.toLowerCase().includes(q) ||
        displayName(h.created_by).toLowerCase().includes(q)
      );
    });
  }, [hackathons, filter, query]);

  const filterTabs: { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: hackathons.length },
    { key: 'active', label: 'Active', count: liveCount },
    ...(draftCount > 0 ? [{ key: 'draft' as const, label: 'Drafts', count: draftCount }] : []),
    { key: 'completed', label: 'Completed', count: completedCount },
  ];

  return (
    <div className="flex-1 overflow-auto gradient-mesh">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-card/90 backdrop-blur-md border-b border-border px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-500/30">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground tracking-tight">Hackathons</h1>
              <p className="text-ui-xs text-muted-foreground">
                Organize, build, judge, and crown a winner
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => void load()}
              className="p-2 rounded-md text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-colors"
              title="Refresh"
              aria-label="Refresh hackathons"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <span data-testid="create-hackathon-btn">
              <PrimaryButton onClick={() => setShowCreate(true)}>
                <Plus className="w-4 h-4" />
                Create Hackathon
              </PrimaryButton>
            </span>
            <DevPersonaPicker />
          </div>
        </div>
      </div>

      {/* Vibrant hero banner */}
      {!loading && !error && hackathons.length > 0 && (
        <div className="max-w-5xl mx-auto px-6 pt-6">
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-rose-500/10 p-6"
          >
            <div className="pointer-events-none absolute -top-12 -right-10 w-48 h-48 rounded-full bg-amber-500/20 blur-3xl animate-pulse-glow" />
            <div className="pointer-events-none absolute -bottom-16 left-10 w-56 h-56 rounded-full bg-rose-500/10 blur-3xl" />
            <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-foreground tracking-tight flex items-center gap-2">
                  Build. Compete. Win.
                  <Sparkles className="w-5 h-5 text-amber-400" />
                </h2>
                <p className="text-ui-sm text-muted-foreground mt-1 max-w-md">
                  Spin up a hackathon, rally teams, ship projects, and let judges and the
                  crowd crown a champion — all in one place.
                </p>
              </div>
              <div className="flex items-center gap-6">
                <HeroStat value={hackathons.length} label="Hackathons" />
                <div className="w-px h-10 bg-border" />
                <HeroStat value={liveCount} label="Active now" accent />
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Body */}
      <div className="max-w-5xl mx-auto px-6 py-6 space-y-5">
        {loading && (
          <div className="flex items-center justify-center py-24 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin mr-2" />
            Loading hackathons…
          </div>
        )}

        {error && !loading && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-ui-sm text-rose-400">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {!loading && !error && hackathons.length === 0 && (
          <div className="text-center py-24">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-secondary flex items-center justify-center mb-4">
              <Trophy className="w-8 h-8 text-muted-foreground" />
            </div>
            <h2 className="text-ui-lg font-semibold text-foreground mb-1">No hackathons yet</h2>
            <p className="text-ui-sm text-muted-foreground mb-5">
              Be the first to run a build-off for your team.
            </p>
            <PrimaryButton onClick={() => setShowCreate(true)} className="mx-auto">
              <Plus className="w-4 h-4" />
              Create the first hackathon
            </PrimaryButton>
          </div>
        )}

        {!loading && !error && hackathons.length > 0 && (
          <>
            {/* Filters & search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {filterTabs.map((t) => {
                  const active = filter === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setFilter(t.key)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-ui-xs font-medium border transition-colors ${
                        active
                          ? 'bg-primary/15 text-primary border-primary/40'
                          : 'bg-card text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {t.label}
                      <span className="text-ui-2xs opacity-75">{t.count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search hackathons…"
                  className={`${inputClass} pl-9 py-1.5 text-ui-xs`}
                />
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center">
                <p className="text-ui-sm text-muted-foreground">
                  No hackathons match your current filter.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filtered.map((h, i) => {
                  const sm = STATUS_META[h.status] ?? STATUS_META.draft;
                  return (
                    <motion.button
                      key={h.hackathon_id}
                      data-testid="hackathon-card"
                      data-hackathon-title={h.title}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.05, type: 'spring', stiffness: 260, damping: 22 }}
                      whileHover={{ y: -4, transition: { duration: 0.18 } }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => navigate(`/hackathons/${h.hackathon_id}`)}
                      className="group relative text-left rounded-xl border border-border bg-card overflow-hidden hover:border-primary/40 hover:shadow-xl hover:shadow-primary/5 transition-all duration-200"
                    >
                      <div className={`h-1 w-full ${sm.text.replace('text', 'bg')}`} />
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <StatusBadge status={h.status} />
                          {h.your_role !== 'participant' && <RoleBadge role={h.your_role} />}
                        </div>
                        <h3 className="text-ui-lg font-bold text-foreground mb-1 group-hover:text-primary transition-colors">
                          {h.title}
                        </h3>
                        <p className="text-ui-xs text-muted-foreground line-clamp-2 min-h-[2rem]">
                          {h.short_description || h.description || 'No description provided.'}
                        </p>
                        <div className="flex items-center justify-between mt-4 pt-3 border-t border-border/60">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-ui-2xs font-semibold text-emerald-400">
                              <Users className="w-3.5 h-3.5" /> {h.team_count}
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-2.5 py-1 text-ui-2xs font-semibold text-sky-400">
                              <FileCode2 className="w-3.5 h-3.5" /> {h.submission_count}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 text-ui-2xs font-medium text-muted-foreground group-hover:text-primary transition-colors">
                            Open
                            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                          </span>
                        </div>
                        <p className="text-ui-2xs text-muted-foreground/60 mt-2">
                          by {displayName(h.created_by)}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {showCreate && (
        <CreateHackathonForm onClose={closeCreate} onCreated={handleCreated} />
      )}
    </div>
  );
}

function HeroStat({ value, label, accent }: { value: number; label: string; accent?: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.15 }}
      className="text-center"
    >
      <div className={`text-3xl font-extrabold tabular-nums ${accent ? 'text-emerald-400' : 'text-foreground'}`}>
        {value}
      </div>
      <div className="text-ui-2xs uppercase tracking-wider text-muted-foreground mt-0.5">{label}</div>
    </motion.div>
  );
}
