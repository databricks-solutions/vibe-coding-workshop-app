/**
 * HackathonPlaybook — the "Playbook" destination under the Hackathons accordion.
 *
 * A how-to guide for running and participating in a hackathon, organized by
 * persona. Illustrated with screenshots + a walkthrough video saved under
 * public/hackathon-docs/.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BookOpen,
  ArrowLeft,
  Trophy,
  Users,
  Gavel,
  Heart,
  PlayCircle,
  ChevronDown,
} from 'lucide-react';
import { ReadinessChecklist } from './ReadinessChecklist';

const MEDIA = '/hackathon-docs';

type Step = { text: string; shot?: string };
type Section = {
  id: string;
  title: string;
  icon: typeof Users;
  accent: string;
  blurb: string;
  steps: Step[];
};

const SECTIONS: Section[] = [
  {
    id: 'organizer',
    title: 'Organizer',
    icon: Trophy,
    accent: 'text-rose-400',
    blurb: 'Create a hackathon, configure rules & visibility, assign judges, and drive it through its lifecycle.',
    steps: [
      { text: 'Open Hackathons from the left sidebar and click "Create Hackathon".', shot: '02-hackathons-list' },
      { text: 'Fill in the details — title, description (AI can draft it), format, team sizes, schedule, prize, topics, judging criteria, community voting, and whether results stay hidden until Completed.', shot: '04-create-form' },
      { text: 'New hackathons start in Draft (private to you and app admins) so you can configure everything before opening registration.', shot: '05-detail-overview' },
      { text: 'Open the Manage tab to edit details anytime, advance or step back the lifecycle (Draft → Registration Open → In Progress → Judging → Completed), or delete an event.', shot: '06-manage-tab' },
      { text: 'Assign judges: search workshop users or invite anyone by email, select several, and assign in one click. Competing team members are automatically excluded to prevent conflicts of interest.', shot: '07-judge-selector' },
      { text: 'Assigned judges appear as removable chips under "Current judges".', shot: '08-judge-assigned' },
    ],
  },
  {
    id: 'participant',
    title: 'Participant',
    icon: Users,
    accent: 'text-emerald-400',
    blurb: 'Form or join a team while registration is open, manage your roster, and submit your project before the deadline.',
    steps: [
      { text: 'Open an active hackathon and go to the Teams tab. Create a team (you become leader), join an open one, or leave/manage your team while registration is open or in progress.', shot: '09-team-created' },
      { text: 'On the Submissions tab, the team leader submits the project — title, description (AI-assisted), and validated http(s) repo / demo / video / slides links. Re-submitting updates the existing entry.', shot: '10-submission' },
    ],
  },
  {
    id: 'judge',
    title: 'Judge',
    icon: Gavel,
    accent: 'text-violet-400',
    blurb: 'Score each submission against the hackathon’s criteria during In Progress and Judging, and leave constructive feedback.',
    steps: [
      { text: 'Once an organizer assigns you, the Judging tab appears. Score each submission 0–10 per criterion; the overall score is their average.', shot: '11-judging' },
      { text: 'AI can draft constructive feedback from your scores. AI-drafted comments carry a transparent "AI-assisted" label until you edit them yourself.', shot: '11-judging' },
    ],
  },
  {
    id: 'voter',
    title: 'Voter & Results',
    icon: Heart,
    accent: 'text-amber-400',
    blurb: 'Cast community (people’s-choice) votes, track the leaderboard, and read judge feedback.',
    steps: [
      { text: 'When community voting is enabled, any user can toggle a vote on submissions during In Progress and Judging.' },
      { text: 'The Results tab ranks submissions by average judge score, tie-broken by votes, with expandable per-judge reviews and feedback. Organizers can optionally hide results until the hackathon is Completed.', shot: '12-results' },
    ],
  },
];

export function HackathonPlaybook() {
  return (
    <div className="flex-1 overflow-auto gradient-mesh">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-card/90 backdrop-blur-md border-b border-border px-6 py-4">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between">
            <Link
              to="/hackathons"
              className="flex items-center gap-1.5 text-ui-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              All hackathons
            </Link>
          </div>
          <div className="flex items-center gap-3 mt-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-emerald-500 flex items-center justify-center shadow-lg shadow-primary/30">
              <BookOpen className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground tracking-tight">
                Hackathon Playbook
              </h1>
              <p className="text-ui-xs text-muted-foreground">
                How to run and take part in a hackathon, end to end
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-6 space-y-6">
        <FacilitatorGuide />
        <WalkthroughVideo />

        {SECTIONS.map((s, i) => (
          <PlaybookSection key={s.id} section={s} defaultOpen={i === 0} />
        ))}
      </div>
    </div>
  );
}

const kickoff = `Subject: Vibe to Value (V2V) Hackathon — kickoff for [Customer]

Let’s turn your prioritized business use cases into working solutions during a 1–3 day, business-led build event in your Databricks environment.

Pre-work: Bring a business owner, a measurable success criterion and one or two engineers per team. Verify workspace and data access before kickoff.

Run of show: Confirm the problem, build with real data, then demo the solution for a business-led executive readout and solution assessment.

After the event, we’ll confirm delivery owners, next steps and a follow-up date.

Event details: [link]

[Your name]`;

function FacilitatorGuide() {
  const [copyStatus, setCopyStatus] = useState('');
  const copyKickoff = async () => {
    try {
      await navigator.clipboard.writeText(kickoff);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Select the email above and copy it manually.');
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-3 text-ui-sm text-foreground">
      <h2 className="text-ui-md font-semibold">Running the event</h2>
      <p>
        Use a workshop to explore ideas. Run a hackathon when the business has chosen a
        problem, assigned a team and secured data access and an executive sponsor.
      </p>
      <ReadinessChecklist />
      <details className="rounded-lg border border-border bg-background/40 px-3 py-2.5">
        <summary className="cursor-pointer font-medium">Kickoff email template</summary>
        <p className="my-3 whitespace-pre-wrap select-text">{kickoff}</p>
        <button type="button" className="font-medium underline underline-offset-4" onClick={copyKickoff}>
          Copy kickoff email
        </button>
        <span role="status" className="ml-2">{copyStatus}</span>
      </details>
      <p><strong>During demos:</strong> Ask the business owner what improved and the technical team what still needs validation.</p>
      <p><strong>At the readout:</strong> Record the sponsor’s decision, production gaps, delivery owner, internal or partner support and follow-up date in your meeting notes.</p>
    </section>
  );
}

function WalkthroughVideo() {
  const [failed, setFailed] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 to-emerald-500/5 overflow-hidden"
    >
      <div className="px-5 py-3 border-b border-border flex items-center gap-2">
        <PlayCircle className="w-4 h-4 text-primary" />
        <span className="text-ui-sm font-semibold text-foreground">Organizer walkthrough</span>
        <span className="text-ui-2xs text-muted-foreground">create → manage → assign judge</span>
      </div>
      {failed ? (
        <div className="px-5 py-8 text-center text-ui-xs text-muted-foreground">
          Walkthrough video is currently unavailable. Follow the step-by-step guide below.
        </div>
      ) : (
        <video
          className="w-full max-h-[28rem] bg-black"
          src={`${MEDIA}/video/organizer-walkthrough.webm`}
          controls
          muted
          playsInline
          onError={() => setFailed(true)}
        />
      )}
    </motion.div>
  );
}

function PlaybookSection({ section, defaultOpen }: { section: Section; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const Icon = section.icon;
  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-secondary/30 transition-colors"
      >
        <div className={`p-2 rounded-md bg-secondary/60 ${section.accent}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-ui-md font-semibold text-foreground">{section.title}</h2>
          <p className="text-ui-xs text-muted-foreground">{section.blurb}</p>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="px-5 pb-5 pt-1 border-t border-border/60 space-y-5">
          {section.steps.map((step, i) => (
            <div key={i} className="flex flex-col gap-2">
              <div className="flex items-start gap-2.5">
                <span
                  className={`flex-shrink-0 w-5 h-5 rounded-full bg-secondary flex items-center justify-center text-ui-2xs font-bold ${section.accent}`}
                >
                  {i + 1}
                </span>
                <p className="text-ui-sm text-foreground leading-relaxed">{step.text}</p>
              </div>
              {step.shot && (
                <img
                  src={`${MEDIA}/${step.shot}.png`}
                  alt={`${section.title} step ${i + 1}`}
                  loading="lazy"
                  className="rounded-lg border border-border ml-7 max-w-full shadow-sm"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
