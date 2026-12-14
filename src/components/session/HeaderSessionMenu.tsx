import { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Save,
  FolderOpen,
  Plus,
  Share2,
  CheckCircle,
  Hash,
  FileText,
  LogOut,
  Loader2,
} from 'lucide-react';

interface HeaderSessionMenuProps {
  sessionId: string | null;
  sessionSaved: boolean;
  sessionName?: string;
  shareUrl: string | null;
  isSaving: boolean;
  currentUser: string;
  completedSteps: number;
  totalSteps: number;
  showProgress: boolean;
  onSave: () => void;
  onLoadSession: () => void;
  onNewSession: () => void;
  onShare: () => void;
}

export function HeaderSessionMenu({
  sessionId,
  sessionSaved,
  sessionName,
  shareUrl,
  isSaving,
  currentUser,
  completedSteps,
  totalSteps,
  showProgress,
  onSave,
  onLoadSession,
  onNewSession,
  onShare
}: HeaderSessionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const safeUser = currentUser || 'user@databricks.com';
  const displayName = safeUser.split('@')[0].replace('.', ' ');
  const initials = displayName
    .split(' ')
    .map(n => n[0])
    .filter(Boolean)
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'U';

  return (
    <div className="ml-auto flex items-center gap-1.5 @min-[42rem]/studio:gap-2">
      {/* Session Status Badge - Hidden on small screens */}
      {sessionId && (
        <div className="hidden @min-[78rem]/studio:flex items-center gap-1.5 px-2.5 py-1.5 bg-secondary/50 rounded-md border border-border/50">
          {sessionName && sessionSaved ? (
            <>
              <FileText className="h-3.5 w-3.5 text-primary" />
              <span className="text-ui-sm font-medium text-foreground truncate max-w-[6.25rem]">
                {sessionName}
              </span>
              <CheckCircle className="h-3 w-3 text-emerald-400" />
            </>
          ) : (
            <>
              <Hash className="h-3 w-3 text-muted-foreground" />
              <span className="text-ui-2xs font-mono text-muted-foreground">
                {sessionId.slice(0, 8)}
              </span>
              {sessionSaved && <CheckCircle className="h-3 w-3 text-emerald-400" />}
            </>
          )}
        </div>
      )}

      {/* Steps Progress Indicator */}
      {showProgress && totalSteps > 0 && (
        <div className="hidden @min-[36rem]/studio:flex items-center gap-1.5 px-2 py-1.5 text-ui-sm text-muted-foreground">
          Steps <span className="font-semibold tabular-nums text-foreground">{completedSteps}/{totalSteps}</span>
          {completedSteps > 0 && (
            <div className="hidden @min-[70rem]/studio:flex w-10 h-1 bg-secondary rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full motion-safe:transition-[width]"
                style={{ width: `${(completedSteps / totalSteps) * 100}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Save Session Button */}
      <button
        onClick={onSave}
        disabled={isSaving || !sessionId}
        aria-label={isSaving ? 'Saving session' : sessionSaved ? 'Update session' : 'Save session'}
        className="flex items-center justify-center h-9 min-w-9 gap-1.5 px-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-ui-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        title={sessionSaved ? 'Update session' : 'Save session'}
      >
        {isSaving ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Save className="h-3.5 w-3.5" />
        )}
        <span className="hidden @min-[23rem]/studio:inline">{isSaving ? 'Saving…' : sessionSaved ? 'Update' : 'Save'}</span>
      </button>

      {/* Start New Session Button */}
      <button
        onClick={onNewSession}
        disabled={!sessionId}
        aria-label="Start new session"
        className="flex items-center justify-center h-9 min-w-9 gap-1.5 px-2 border border-border bg-card text-foreground hover:bg-secondary rounded-lg text-ui-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        title="Start a fresh session"
      >
        <Plus className="h-3.5 w-3.5" />
        <span className="hidden @min-[48rem]/studio:inline">New session</span>
      </button>

      {/* User Menu Dropdown */}
      <div className="relative" ref={menuRef}>
        <button
          ref={triggerRef}
          aria-expanded={isOpen}
          aria-label={`Session menu for ${displayName}`}
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center h-9 gap-1.5 px-1 rounded-lg hover:bg-secondary transition-colors"
        >
          {/* Avatar */}
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-primary to-emerald-500 flex items-center justify-center text-white text-ui-xs font-semibold">
            {initials}
          </div>
          <span className="hidden @min-[70rem]/studio:block max-w-32 truncate text-ui-sm font-medium capitalize">{displayName}</span>
          <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {/* Dropdown Menu */}
        {isOpen && (
          <div className="absolute right-0 top-full mt-1.5 w-64 max-w-[calc(100vw-2rem)] max-h-[65dvh] overflow-y-auto bg-card rounded-xl border border-border shadow-lg z-50 animate-fade-in">
            {/* User Info Header */}
            <div className="px-3 py-2.5 border-b border-border bg-secondary/30">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-emerald-500 flex items-center justify-center text-white text-ui-xs font-semibold">
                  {initials}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-ui-sm font-medium text-foreground capitalize truncate">
                    {displayName}
                  </p>
                  <p className="text-ui-2xs text-muted-foreground truncate">
                    {currentUser}
                  </p>
                </div>
              </div>
            </div>

            {/* Session Section */}
            <div className="px-1.5 py-1.5 border-b border-border">
              <div className="px-2 py-1.5 text-ui-xs text-muted-foreground">
                <p className="font-semibold text-foreground truncate">{sessionSaved && sessionName ? sessionName : 'Session'}</p>
                {sessionId && <p className="font-mono">#{sessionId.slice(0, 8)}</p>}
                {totalSteps > 0 && <p>Build steps: {completedSteps}/{totalSteps}</p>}
              </div>
              
              <button
                onClick={() => { onSave(); setIsOpen(false); }}
                disabled={isSaving || !sessionId}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-ui-sm text-foreground hover:bg-secondary/50 transition-colors disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                ) : (
                  <Save className="h-3.5 w-3.5 text-primary" />
                )}
                <span>{sessionSaved ? 'Update Session' : 'Save Session'}</span>
              </button>

              {sessionSaved && shareUrl && (
                <button
                  onClick={() => { onShare(); setIsOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-ui-sm text-foreground hover:bg-secondary/50 transition-colors"
                >
                  <Share2 className="h-3.5 w-3.5 text-blue-400" />
                  <span>Copy Share Link</span>
                </button>
              )}

              <button
                onClick={() => { onLoadSession(); setIsOpen(false); }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-ui-sm text-foreground hover:bg-secondary/50 transition-colors"
              >
                <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                <span>My Saved Sessions</span>
              </button>

              <button
                onClick={() => { onNewSession(); setIsOpen(false); }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-ui-sm text-foreground hover:bg-secondary/50 transition-colors"
              >
                <Plus className="h-3.5 w-3.5 text-emerald-400" />
                <span>New Session</span>
              </button>
            </div>

            {/* Sign Out (placeholder) */}
            <div className="px-1.5 py-1.5">
              <button
                disabled
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-ui-sm text-muted-foreground cursor-not-allowed opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
