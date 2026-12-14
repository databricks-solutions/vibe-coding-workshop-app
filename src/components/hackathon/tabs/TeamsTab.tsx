/** Teams tab — browse teams; participants can create, join, leave, or manage their team. */

import { useState } from 'react';
import {
  Users,
  Crown,
  Plus,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  LogOut,
  Trash2,
  UserMinus,
  Lock,
} from 'lucide-react';
import { apiClient, type HackathonDetail, type HackathonTeam } from '../../../api/client';
import { PrimaryButton, GhostButton } from '../hackathonShared';
import { inputClass, TEAM_ACTIVE_STATUSES, STATUS_META } from '../hackathonStyles';
import { AIGenerateButton } from '../AIGenerateButton';

export function TeamsTab({
  detail,
  onChanged,
}: {
  detail: HackathonDetail;
  onChanged: () => Promise<void> | void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [busyTeam, setBusyTeam] = useState<string | null>(null);
  const [confirmDeleteTeam, setConfirmDeleteTeam] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const me = detail.your_email.toLowerCase();
  const onTeam = detail.my_team_ids.length > 0;
  const isJudge = detail.your_role === 'judge';
  const teamsOpen = TEAM_ACTIVE_STATUSES.has(detail.status);
  const capacityReached = detail.participant_count >= detail.max_participants;
  const canJoinOrCreate = teamsOpen && !onTeam && !isJudge && !capacityReached;

  const join = async (team: HackathonTeam) => {
    setBusyTeam(team.team_id);
    setError(null);
    try {
      await apiClient.joinTeam(detail.hackathon_id, team.team_id);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to join team');
    } finally {
      setBusyTeam(null);
    }
  };

  const leave = async (team: HackathonTeam) => {
    setBusyTeam(team.team_id);
    setError(null);
    try {
      await apiClient.leaveTeam(detail.hackathon_id, team.team_id);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to leave team');
    } finally {
      setBusyTeam(null);
    }
  };

  const deleteTeam = async (team: HackathonTeam) => {
    setBusyTeam(team.team_id);
    setError(null);
    try {
      await apiClient.deleteTeam(detail.hackathon_id, team.team_id);
      setConfirmDeleteTeam(null);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete team');
    } finally {
      setBusyTeam(null);
    }
  };

  const removeMember = async (team: HackathonTeam, email: string) => {
    setBusyTeam(team.team_id);
    setError(null);
    try {
      await apiClient.removeTeamMember(detail.hackathon_id, team.team_id, email);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove member');
    } finally {
      setBusyTeam(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-ui-sm text-muted-foreground">
          {detail.teams.length} {detail.teams.length === 1 ? 'team' : 'teams'} · team size{' '}
          {detail.min_team_size}–{detail.max_team_size} · {detail.participant_count}/{detail.max_participants} participants
        </p>
        {canJoinOrCreate && (
          <PrimaryButton onClick={() => setShowCreate(true)}>
            <Plus className="w-4 h-4" />
            Create a team
          </PrimaryButton>
        )}
        {onTeam && (
          <span className="inline-flex items-center gap-1.5 text-ui-xs text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            You&apos;re on a team
          </span>
        )}
      </div>

      {!teamsOpen && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-ui-xs text-muted-foreground">
          <Lock className="w-4 h-4 flex-shrink-0" />
          Team rosters are locked while this hackathon is in “{STATUS_META[detail.status]?.label ?? detail.status}”.
          Teams can form during Registration Open and In Progress.
        </div>
      )}

      {teamsOpen && isJudge && (
        <div className="flex items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3.5 py-2.5 text-ui-xs text-violet-400">
          <Lock className="w-4 h-4 flex-shrink-0" />
          Assigned judges cannot join or create competing teams in this hackathon.
        </div>
      )}

      {teamsOpen && !onTeam && !isJudge && capacityReached && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-ui-xs text-amber-400">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          This hackathon has reached its maximum capacity of {detail.max_participants} participants.
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-ui-xs text-rose-400">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {detail.teams.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-8 text-center">
          <Users className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
          <p className="text-ui-sm text-muted-foreground">
            No teams yet. {canJoinOrCreate ? 'Create the first one!' : ''}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {detail.teams.map((team) => {
            const full = team.member_count >= team.max_members;
            const isLeader = team.leader_email.toLowerCase() === me;
            const canManageTeam = isLeader || detail.can_manage;
            const canMutateRoster = detail.can_manage || teamsOpen;
            const busy = busyTeam === team.team_id;
            const isConfirmingDelete = confirmDeleteTeam === team.team_id;

            return (
              <div
                key={team.team_id}
                className={`rounded-xl border bg-card p-4 ${
                  team.is_mine ? 'border-primary/40' : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h3 className="text-ui-md font-semibold text-foreground">{team.name}</h3>
                  {team.is_mine && (
                    <span className="text-ui-2xs font-medium text-primary bg-primary/10 rounded-full px-2 py-0.5">
                      Your team
                    </span>
                  )}
                </div>
                {team.description && (
                  <p className="text-ui-xs text-muted-foreground mb-3">{team.description}</p>
                )}
                <div className="space-y-1.5 mb-3">
                  {team.members.map((m) => {
                    const isMemberLeader = m.role === 'leader';
                    const canKick =
                      canManageTeam &&
                      canMutateRoster &&
                      !isMemberLeader &&
                      m.email.toLowerCase() !== me;
                    return (
                      <div key={m.email} className="flex items-center justify-between gap-2 text-ui-xs text-foreground">
                        <span className="flex items-center gap-1.5 min-w-0 truncate">
                          {isMemberLeader ? (
                            <Crown className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                          ) : (
                            <Users className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                          )}
                          <span className="truncate">{m.name}</span>
                        </span>
                        {canKick && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void removeMember(team, m.email)}
                            title={`Remove ${m.name} from team`}
                            aria-label={`Remove ${m.name}`}
                            className="p-1 rounded text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <span className="text-ui-2xs text-muted-foreground">
                    {team.member_count}/{team.max_members} members
                    {team.has_submission && ' · submitted'}
                  </span>

                  <div className="flex items-center gap-2">
                    {canJoinOrCreate && (
                      <GhostButton
                        onClick={() => void join(team)}
                        disabled={full || busy}
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        {full ? 'Full' : 'Join'}
                      </GhostButton>
                    )}

                    {team.is_mine && teamsOpen && (
                      <GhostButton
                        onClick={() => void leave(team)}
                        disabled={busy}
                        className="text-ui-2xs px-2.5 py-1.5"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                        Leave
                      </GhostButton>
                    )}

                    {canManageTeam && canMutateRoster && (
                      isConfirmingDelete ? (
                        <span className="inline-flex items-center gap-1.5 text-ui-2xs">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteTeam(team)}
                            className="px-2 py-1 rounded bg-rose-600 text-white font-medium hover:bg-rose-500 disabled:opacity-50"
                            data-testid={`confirm-delete-team-${team.team_id}`}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteTeam(null)}
                            className="px-1.5 py-1 text-muted-foreground hover:text-foreground"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteTeam(team.team_id)}
                          title="Delete team"
                          aria-label={`Delete ${team.name}`}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          data-testid={`delete-team-${team.team_id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <CreateTeamModal
          detail={detail}
          onClose={() => setShowCreate(false)}
          onCreated={async () => {
            setShowCreate(false);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}

function CreateTeamModal({
  detail,
  onClose,
  onCreated,
}: {
  detail: HackathonDetail;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!name.trim()) {
      setError('A team name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiClient.createTeam(detail.hackathon_id, {
        name: name.trim(),
        description: description.trim(),
        max_members: detail.max_team_size,
      });
      await onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create team');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-ui-md font-semibold text-foreground">Create a team</h2>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-ui-xs text-rose-400">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}
          <div>
            <label className="block text-ui-xs font-medium text-foreground mb-1.5">
              Team name<span className="text-rose-400 ml-0.5">*</span>
            </label>
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. The Data Wranglers"
            />
          </div>
          <div>
            <label className="block text-ui-xs font-medium text-foreground mb-1.5">
              Description
            </label>
            <textarea
              className={`${inputClass} min-h-[4rem] resize-y`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What's your team about?"
            />
            <div className="mt-1.5">
              <AIGenerateButton
                field="team_description"
                label="Draft bio with AI"
                context={{
                  team_name: name,
                  hackathon_title: detail.title,
                  notes: description,
                }}
                onGenerated={setDescription}
              />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-border">
          <GhostButton onClick={onClose} disabled={saving}>
            Cancel
          </GhostButton>
          <PrimaryButton onClick={submit} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Create team
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}
