/**
 * Manage tab — organizer & APP_ADMIN controls:
 *   - Advance or step back lifecycle status (with inline confirmation on Complete / rollback)
 *   - Edit hackathon details & settings
 *   - Manage judges
 *   - Delete hackathon (danger zone with inline confirmation)
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Gavel,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Pencil,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import {
  apiClient,
  type HackathonDetail,
  type HackathonStatus,
} from '../../../api/client';
import { PrimaryButton, GhostButton, StatusBadge } from '../hackathonShared';
import { STATUS_ORDER, STATUS_META } from '../hackathonStyles';
import { JudgeSelector } from '../JudgeSelector';
import { CreateHackathonForm } from '../CreateHackathonForm';

const PHASE_HELP: Record<HackathonStatus, string> = {
  draft: 'Private to you (and app admins). Open registration when you are ready for participants.',
  registration_open: 'Visible to everyone. Teams can form and submit projects.',
  in_progress: 'Teams can form/submit, and judges & voters can begin scoring and voting.',
  judging: 'Teams and submissions are locked. Judges score and voters cast community votes.',
  completed: 'Event is finalized and read-only. Final results are revealed to everyone.',
};

export function ManageTab({
  detail,
  onChanged,
}: {
  detail: HackathonDetail;
  onChanged: () => Promise<void> | void;
}) {
  const navigate = useNavigate();
  const [statusBusy, setStatusBusy] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<HackathonStatus | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentIdx = STATUS_ORDER.indexOf(detail.status);
  const prevStatus: HackathonStatus | null = currentIdx > 0 ? STATUS_ORDER[currentIdx - 1] : null;
  const nextStatus: HackathonStatus | null =
    currentIdx >= 0 && currentIdx < STATUS_ORDER.length - 1
      ? STATUS_ORDER[currentIdx + 1]
      : null;

  const applyStatus = async (status: HackathonStatus) => {
    setStatusBusy(true);
    setError(null);
    try {
      await apiClient.updateHackathon(detail.hackathon_id, { status });
      setPendingStatus(null);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update status');
    } finally {
      setStatusBusy(false);
    }
  };

  const requestStatusChange = (target: HackathonStatus) => {
    const targetIdx = STATUS_ORDER.indexOf(target);
    const isRollback = targetIdx < currentIdx;
    const isCompleting = target === 'completed';
    if (isRollback || isCompleting) {
      setPendingStatus(target);
      return;
    }
    void applyStatus(target);
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await apiClient.deleteHackathon(detail.hackathon_id);
      navigate('/hackathons', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete hackathon');
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {detail.is_admin && detail.your_role !== 'organizer' && (
        <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-ui-xs text-sky-400">
          <ShieldCheck className="w-4 h-4 flex-shrink-0" />
          You have facilitator admin permissions for this hackathon (organized by {detail.organizer_name}).
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-ui-xs text-rose-400">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* Details & Edit */}
      <div className="rounded-xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-ui-sm font-semibold text-foreground">Hackathon settings</h3>
          <p className="text-ui-2xs text-muted-foreground mt-0.5">
            Update title, schedule, team sizes, rules, judging criteria, voting, or results reveal.
          </p>
        </div>
        <span data-testid="hk-edit-btn">
          <GhostButton onClick={() => setShowEdit(true)}>
            <Pencil className="w-4 h-4" />
            Edit details
          </GhostButton>
        </span>
      </div>

      {/* Lifecycle */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div>
          <h3 className="text-ui-sm font-semibold text-foreground mb-1">Lifecycle</h3>
          <p className="text-ui-2xs text-muted-foreground">{PHASE_HELP[detail.status]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_ORDER.map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <span
                className={`text-ui-2xs font-medium px-2 py-0.5 rounded-full ${
                  i <= currentIdx
                    ? `${STATUS_META[s].text} ${STATUS_META[s].bg}`
                    : 'text-muted-foreground/50 bg-secondary/40'
                }`}
              >
                {STATUS_META[s].label}
              </span>
              {i < STATUS_ORDER.length - 1 && (
                <ArrowRight className="w-3 h-3 text-muted-foreground/40" />
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-ui-xs text-muted-foreground">Current:</span>
          <StatusBadge status={detail.status} />
          <div className="flex items-center gap-2 ml-auto">
            {prevStatus && (
              <GhostButton
                onClick={() => requestStatusChange(prevStatus)}
                disabled={statusBusy}
              >
                <ArrowLeft className="w-4 h-4" />
                Back to “{STATUS_META[prevStatus].label}”
              </GhostButton>
            )}
            {nextStatus ? (
              <PrimaryButton
                onClick={() => requestStatusChange(nextStatus)}
                disabled={statusBusy}
              >
                {statusBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                Advance to “{STATUS_META[nextStatus].label}”
              </PrimaryButton>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-ui-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                Hackathon complete
              </span>
            )}
          </div>
        </div>

        {pendingStatus && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-ui-xs">
            <span className="text-foreground">
              {pendingStatus === 'completed'
                ? 'Mark this hackathon Completed? Scoring and voting will lock, and final results will be revealed to everyone.'
                : `Move status back to “${STATUS_META[pendingStatus].label}”?`}
            </span>
            <div className="flex items-center gap-2 flex-shrink-0">
              <GhostButton onClick={() => setPendingStatus(null)} disabled={statusBusy}>
                Cancel
              </GhostButton>
              <PrimaryButton onClick={() => void applyStatus(pendingStatus)} disabled={statusBusy}>
                {statusBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                Confirm
              </PrimaryButton>
            </div>
          </div>
        )}
      </div>

      {/* Judges */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="text-ui-sm font-semibold text-foreground mb-1 flex items-center gap-2">
          <Gavel className="w-4 h-4" />
          Judges
        </h3>
        <p className="text-ui-2xs text-muted-foreground mb-3">
          Select workshop users to judge, or invite anyone by email.
        </p>
        <JudgeSelector
          hackathonId={detail.hackathon_id}
          judges={detail.judges}
          onChanged={onChanged}
        />
      </div>

      {/* Danger zone */}
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-ui-sm font-semibold text-rose-400">Delete hackathon</h3>
            <p className="text-ui-2xs text-muted-foreground mt-0.5">
              Permanently deletes this hackathon along with all teams, submissions, scores, and votes.
            </p>
          </div>
          {!confirmDelete ? (
            <button
              type="button"
              data-testid="hk-delete-btn"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-ui-xs font-medium border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              Delete hackathon
            </button>
          ) : (
            <div className="flex items-center gap-2 flex-shrink-0">
              <GhostButton onClick={() => setConfirmDelete(false)} disabled={deleting}>
                Cancel
              </GhostButton>
              <button
                type="button"
                data-testid="hk-delete-confirm"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-ui-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                Confirm delete
              </button>
            </div>
          )}
        </div>
      </div>

      {showEdit && (
        <CreateHackathonForm
          initial={detail}
          onClose={() => setShowEdit(false)}
          onSaved={async () => {
            setShowEdit(false);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}
