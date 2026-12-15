/**
 * Results tab — computed leaderboard (avg judge score, tie-broken by votes),
 * optional hidden-until-completed reveal, and expandable judge feedback with
 * AI-assisted transparency labels.
 */

import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Trophy,
  Medal,
  Award,
  Heart,
  Gavel,
  Loader2,
  AlertCircle,
  Github,
  ExternalLink,
  RefreshCw,
  EyeOff,
  ChevronDown,
  Sparkles,
  MessageSquare,
} from 'lucide-react';
import { apiClient, type HackathonResults, type HackathonResultRow } from '../../../api/client';
import { safeHttpUrl } from '../hackathonStyles';

export function ResultsTab({ hackathonId }: { hackathonId: string }) {
  const [data, setData] = useState<HackathonResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await apiClient.getHackathonResults(hackathonId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load results');
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin mr-2" />
        Loading results…
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-ui-sm text-rose-400">
        <AlertCircle className="w-4 h-4 flex-shrink-0" />
        {error}
      </div>
    );
  }
  if (!data) return null;

  if (data.results_hidden && !data.can_manage) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center space-y-2">
        <EyeOff className="w-8 h-8 mx-auto text-muted-foreground" />
        <h3 className="text-ui-md font-semibold text-foreground">Results are hidden for now</h3>
        <p className="text-ui-sm text-muted-foreground max-w-md mx-auto">
          The organizer has configured results to remain hidden until judging finishes and the hackathon is marked Completed.
        </p>
      </div>
    );
  }

  if (data.results.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card/50 p-8 text-center">
        <Trophy className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
        <p className="text-ui-sm text-muted-foreground">No results yet — submissions and scores will appear here.</p>
      </div>
    );
  }

  const winner = data.results[0];
  const isComplete = data.status === 'completed';

  const toggleRow = (sid: string) => {
    setExpanded((prev) => ({ ...prev, [sid]: !prev[sid] }));
  };

  return (
    <div className="space-y-4">
      {data.results_hidden && data.can_manage && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-ui-xs text-amber-400">
          <EyeOff className="w-4 h-4 flex-shrink-0" />
          Organizer preview — participants cannot see results until you advance the hackathon to Completed.
        </div>
      )}

      {/* The API also returns unreviewed projects with a numeric score of zero. */}
      {winner.judge_count === 0 ? (
        <p className="rounded-xl border border-border bg-card p-4 text-ui-sm text-foreground">
          {isComplete ? 'No winner to display: the top entry has no reviews.' : 'Waiting for reviews before showing a leader.'}
        </p>
      ) : (
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 to-orange-500/5 p-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/30 animate-crown-glow flex-shrink-0">
              <Trophy className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-ui-2xs uppercase tracking-wider text-amber-400 font-semibold">
                {isComplete ? 'Winner' : 'Currently leading'}
              </p>
              <h3 className="text-ui-lg font-bold text-foreground">{winner.title}</h3>
              <p className="text-ui-xs text-muted-foreground">
                {winner.team_name} · {winner.avg_score.toFixed(1)}/10 avg
                {data.has_voting ? ` · ${winner.vote_count} votes` : ''}
              </p>
            </div>
          </div>
        </motion.div>
      )}

      <div className="flex items-center justify-between">
        <p className="text-ui-xs text-muted-foreground">
          {data.has_voting
            ? 'Ranked by average judge score, tie-broken by community votes.'
            : 'Ranked by average judge score.'}
        </p>
        <button
          onClick={() => void load()}
          className="p-1.5 rounded-md text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-colors"
          title="Refresh"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2">
        {data.results.map((r, i) => (
          <ResultCard
            key={r.submission_id}
            row={r}
            index={i}
            hasVoting={data.has_voting}
            isExpanded={!!expanded[r.submission_id]}
            onToggle={() => toggleRow(r.submission_id)}
          />
        ))}
      </div>
    </div>
  );
}

function ResultCard({
  row,
  index,
  hasVoting,
  isExpanded,
  onToggle,
}: {
  row: HackathonResultRow;
  index: number;
  hasVoting: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const hasFeedback = row.feedback_items && row.feedback_items.length > 0;
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.04 }}
      className={`rounded-xl border overflow-hidden ${
        index === 0 && row.judge_count > 0 ? 'border-amber-500/30 bg-amber-500/5' : 'border-border bg-card'
      }`}
    >
      <div className="flex items-center gap-4 p-4">
        {row.judge_count > 0 && <RankBadge rank={row.rank} />}
        <div className="flex-1 min-w-0">
          <h4 className="text-ui-sm font-semibold text-foreground truncate">{row.title}</h4>
          <p className="text-ui-2xs text-muted-foreground">{row.team_name}</p>
          <div className="flex items-center gap-3 mt-1.5">
            <ResultLink icon={Github} url={row.repo_url} label="Repository" />
            <ResultLink icon={ExternalLink} url={row.demo_url} label="Demo" />
            {hasFeedback && (
              <button
                type="button"
                onClick={onToggle}
                data-testid={`toggle-feedback-${row.submission_id}`}
                className="inline-flex items-center gap-1 text-ui-2xs text-primary hover:underline"
              >
                <MessageSquare className="w-3 h-3" />
                {row.feedback_items.length} judge {row.feedback_items.length === 1 ? 'review' : 'reviews'}
                <ChevronDown className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 text-ui-xs flex-shrink-0">
          <Metric
            icon={Gavel}
            value={row.judge_count ? row.avg_score.toFixed(1) : '—'}
            sub={row.judge_count ? `${row.judge_count} ${row.judge_count === 1 ? 'judge' : 'judges'}` : 'No reviews'}
          />
          {hasVoting && <Metric icon={Heart} value={`${row.vote_count}`} sub="votes" />}
        </div>
      </div>

      {hasFeedback && isExpanded && (
        <div className="border-t border-border/60 bg-background/40 px-4 py-3 space-y-3">
          {row.feedback_items.map((item, idx) => (
            <div key={idx} className="rounded-lg border border-border/60 bg-card p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-ui-xs font-semibold text-foreground">{item.judge_name}</span>
                  <span className="text-ui-2xs font-mono text-primary font-semibold">
                    {item.overall.toFixed(1)}/10
                  </span>
                </div>
                {item.ai_assisted && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-ui-2xs font-medium text-violet-400">
                    <Sparkles className="w-3 h-3" />
                    AI-assisted
                  </span>
                )}
              </div>
              {Object.keys(item.criteria || {}).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(item.criteria).map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded bg-secondary px-1.5 py-0.5 text-ui-2xs text-muted-foreground"
                    >
                      {k}: <span className="text-foreground font-medium">{v}</span>
                    </span>
                  ))}
                </div>
              )}
              {item.feedback ? (
                <p className="text-ui-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  {item.feedback}
                </p>
              ) : (
                <p className="text-ui-2xs text-muted-foreground/60 italic">No written comments.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1)
    return (
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/30 flex-shrink-0">
        <Trophy className="w-4 h-4 text-white" />
      </div>
    );
  if (rank === 2)
    return (
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-300 to-slate-500 flex items-center justify-center flex-shrink-0">
        <Medal className="w-4 h-4 text-white" />
      </div>
    );
  if (rank === 3)
    return (
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center flex-shrink-0">
        <Award className="w-4 h-4 text-white" />
      </div>
    );
  return (
    <div className="w-9 h-9 rounded-xl bg-secondary flex items-center justify-center flex-shrink-0">
      <span className="text-ui-sm font-bold text-muted-foreground">{rank}</span>
    </div>
  );
}

function Metric({
  icon: Icon,
  value,
  sub,
}: {
  icon: typeof Gavel;
  value: string;
  sub: string;
}) {
  return (
    <div className="text-right">
      <div className="flex items-center justify-end gap-1 text-foreground font-semibold">
        <Icon className="w-3.5 h-3.5 text-muted-foreground" />
        {value}
      </div>
      <div className="text-ui-2xs text-muted-foreground">{sub}</div>
    </div>
  );
}

function ResultLink({
  icon: Icon,
  url,
  label,
}: {
  icon: typeof Github;
  url: string;
  label: string;
}) {
  const safe = safeHttpUrl(url);
  if (!safe) return null;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="text-muted-foreground hover:text-primary transition-colors"
    >
      <Icon className="w-3.5 h-3.5" />
    </a>
  );
}
