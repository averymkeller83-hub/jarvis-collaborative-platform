import { useState, useMemo, type ElementType } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Info, CheckCircle2, AlertTriangle, XCircle, AlertOctagon,
  ChevronDown, ChevronRight, Bot, User, Monitor, Search,
  Activity as ActivityIcon,
} from 'lucide-react';
import { GlassPanel, SearchInput, EmptyState, LoadingSpinner } from '@/components/common';
import { Header } from '@/components/layout';
import { getActivities } from '@/lib/api';
import { formatRelativeTime, cn } from '@/lib/utils';
import type { Activity as ActivityType } from '@/types';

// ─── Severity config ────────────────────────────────────────────────
const severityConfig: Record<string, { icon: ElementType; color: string; label: string }> = {
  info:     { icon: Info,           color: '#007AFF', label: 'Info' },
  success:  { icon: CheckCircle2,   color: '#30D158', label: 'Success' },
  warning:  { icon: AlertTriangle,  color: '#FF9F0A', label: 'Warning' },
  error:    { icon: XCircle,        color: '#FF453A', label: 'Error' },
  critical: { icon: AlertOctagon,   color: '#FF453A', label: 'Critical' },
};

const severityKeys = ['all', 'info', 'success', 'warning', 'error', 'critical'] as const;

// ─── Activity type config ────────────────────────────────────────────
const typeConfig: Record<string, { icon: ElementType; label: string }> = {
  agent:    { icon: Bot,     label: 'Agent' },
  system:   { icon: Monitor, label: 'System' },
  user:     { icon: User,    label: 'User' },
  research: { icon: Search,  label: 'Research' },
};

// ─── Actor badge config ─────────────────────────────────────────────
const actorConfig: Record<string, { icon: ElementType; bg: string; text: string }> = {
  user:   { icon: User,    bg: 'bg-blue-500/15',   text: 'text-blue-400' },
  agent:  { icon: Bot,     bg: 'bg-purple-500/15',  text: 'text-purple-400' },
  system: { icon: Monitor, bg: 'bg-white/[0.08]',   text: 'text-white/60' },
};

// ─── Time grouping ──────────────────────────────────────────────────
function groupActivitiesByDate(activities: ActivityType[]) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;

  const groups: { label: string; items: ActivityType[] }[] = [];
  const map = new Map<string, ActivityType[]>();

  for (const a of activities) {
    const ts = new Date(a.timestamp).getTime();
    let label: string;
    if (ts >= todayStart) {
      label = 'Today';
    } else if (ts >= yesterdayStart) {
      label = 'Yesterday';
    } else {
      const d = new Date(a.timestamp);
      label = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    }
    if (!map.has(label)) {
      map.set(label, []);
      groups.push({ label, items: map.get(label)! });
    }
    map.get(label)!.push(a);
  }

  return groups;
}

// ─── DateSeparator ──────────────────────────────────────────────────
function DateSeparator({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="text-xs font-semibold text-white/40 uppercase tracking-wider whitespace-nowrap">
        {label}
      </span>
      <div className="flex-1 h-px bg-white/[0.08]" />
    </div>
  );
}

// ─── ActivityRow ────────────────────────────────────────────────────
function ActivityRow({ activity }: { activity: ActivityType }) {
  const [expanded, setExpanded] = useState(false);
  const navigate = useNavigate();
  const config = severityConfig[activity.severity] || severityConfig.info;
  const actor = actorConfig[activity.actor_type] || actorConfig.system;
  const SevIcon = config.icon;
  const ActorIcon = actor.icon;
  const hasMetadata = activity.metadata && Object.keys(activity.metadata).length > 0;
  const hasLinks = activity.agent_id || activity.project_id;
  const isExpandable = hasMetadata || hasLinks || (activity.description && activity.description.length > 80);

  return (
    <div
      className={cn(
        'rounded-xl transition-colors',
        isExpandable ? 'cursor-pointer hover:bg-white/[0.04]' : '',
        expanded ? 'bg-white/[0.03]' : '',
      )}
      onClick={() => isExpandable && setExpanded(!expanded)}
    >
      <div className="flex items-start gap-3 p-3">
        {/* Severity icon */}
        <div
          className="p-2 rounded-lg mt-0.5 flex-shrink-0"
          style={{ backgroundColor: `${config.color}15` }}
        >
          <SevIcon className="w-4 h-4" style={{ color: config.color }} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            {typeConfig[activity.activity_type] && (() => {
              const TypeBadgeIcon = typeConfig[activity.activity_type].icon;
              return <TypeBadgeIcon className="w-3 h-3 text-white/30 flex-shrink-0" />;
            })()}
            <p className="text-sm font-medium text-white truncate">{activity.title}</p>
            {activity.requires_action && !activity.action_taken && (
              <span className="w-2 h-2 rounded-full bg-orange-400 flex-shrink-0" title="Requires action" />
            )}
          </div>
          {activity.description && (
            <p className={cn('text-xs text-white/50 mt-0.5', !expanded && 'truncate')}>
              {activity.description}
            </p>
          )}
        </div>

        {/* Right side: actor + time + expand */}
        <div className="flex items-center gap-2.5 flex-shrink-0">
          {/* Actor badge */}
          <div className={cn('flex items-center gap-1.5 px-2 py-1 rounded-lg', actor.bg)}>
            <ActorIcon className={cn('w-3 h-3', actor.text)} />
            <span className={cn('text-xs font-medium', actor.text)}>
              {activity.actor_name}
            </span>
          </div>

          {/* Timestamp */}
          <span className="text-xs text-white/35 whitespace-nowrap min-w-[50px] text-right">
            {formatRelativeTime(activity.timestamp)}
          </span>

          {/* Expand chevron */}
          {isExpandable && (
            <div className="text-white/30">
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </div>
          )}
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="px-3 pb-3 pl-12 space-y-2">
          {activity.description && activity.description.length > 80 && (
            <p className="text-sm text-white/60 leading-relaxed">{activity.description}</p>
          )}
          {hasMetadata && (
            <div className="bg-white/[0.04] rounded-lg p-3 space-y-1.5">
              {Object.entries(activity.metadata).map(([key, value]) => (
                <div key={key} className="flex items-start gap-2 text-xs">
                  <span className="text-white/40 font-medium min-w-[100px]">{key}</span>
                  <span className="text-white/60 break-all">{String(value)}</span>
                </div>
              ))}
            </div>
          )}
          {hasLinks && (
            <div className="flex items-center gap-2 flex-wrap">
              {activity.agent_id && (
                <button
                  onClick={(e) => { e.stopPropagation(); navigate('/agents'); }}
                  className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-2"
                >
                  View Agent
                </button>
              )}
              {activity.project_id && (
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(`/projects/${activity.project_id}`); }}
                  className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-2"
                >
                  View Project
                </button>
              )}
            </div>
          )}
          <div className="flex items-center gap-3 text-xs text-white/30">
            <span>Type: {activity.activity_type}</span>
            <span>Severity: {config.label}</span>
            {activity.is_read && <span>Read</span>}
            {activity.action_taken && <span>Action taken</span>}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ──────────────────────────────────────────────────────
export function Activity() {
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['activities', typeFilter !== 'all' ? typeFilter : undefined],
    queryFn: () => getActivities({ limit: 200, type: typeFilter !== 'all' ? typeFilter : undefined }),
    refetchInterval: 10_000,
  });

  const activities = data?.activities ?? [];

  // Severity counts for chip badges
  const severityCounts = useMemo(() => {
    const counts: Record<string, number> = { all: activities.length };
    for (const a of activities) {
      counts[a.severity] = (counts[a.severity] || 0) + 1;
    }
    return counts;
  }, [activities]);

  // Type counts for type filter badges
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: activities.length };
    for (const a of activities) {
      counts[a.activity_type] = (counts[a.activity_type] || 0) + 1;
    }
    return counts;
  }, [activities]);

  // Available type keys (only show types that have activities, or all if type filter is 'all')
  const typeKeys = useMemo(() => {
    const keys = ['all'];
    for (const key of Object.keys(typeConfig)) {
      if (typeFilter === 'all' ? (typeCounts[key] || 0) > 0 : true) {
        keys.push(key);
      }
    }
    return keys;
  }, [typeCounts, typeFilter]);

  // Filtered activities
  const filtered = useMemo(() => {
    let list = activities;
    if (severityFilter !== 'all') {
      list = list.filter((a) => a.severity === severityFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.description?.toLowerCase().includes(q) ||
          a.actor_name.toLowerCase().includes(q),
      );
    }
    return list;
  }, [activities, severityFilter, search]);

  const groups = useMemo(() => groupActivitiesByDate(filtered), [filtered]);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-4 md:p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          {/* Page header */}
          <div>
            <h1 className="text-2xl font-bold text-white">Activity</h1>
            <p className="text-white/50 text-sm mt-1">System-wide activity log</p>
          </div>

          {/* Filter bar */}
          <div className="flex flex-col gap-3">
            {/* Type filter chips */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-white/35 mr-1">Type:</span>
              {typeKeys.map((key) => {
                const isAll = key === 'all';
                const active = typeFilter === key;
                const tc = isAll ? null : typeConfig[key];
                const TypeIcon = tc?.icon;

                return (
                  <button
                    key={key}
                    onClick={() => setTypeFilter(key)}
                    className={cn(
                      'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all',
                      active
                        ? 'bg-white/[0.12] text-white border border-white/[0.15]'
                        : 'bg-white/[0.04] text-white/50 border border-transparent hover:bg-white/[0.08] hover:text-white/70',
                    )}
                  >
                    {TypeIcon && <TypeIcon className="w-3.5 h-3.5" />}
                    <span>{isAll ? 'All' : tc!.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
              {/* Severity chips */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-white/35 mr-1">Severity:</span>
                {severityKeys.map((key) => {
                  const isAll = key === 'all';
                  const active = severityFilter === key;
                  const config = isAll ? null : severityConfig[key];
                  const count = severityCounts[key] || 0;

                  return (
                    <button
                      key={key}
                      onClick={() => setSeverityFilter(key)}
                      className={cn(
                        'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all',
                        active
                          ? 'bg-white/[0.12] text-white border border-white/[0.15]'
                          : 'bg-white/[0.04] text-white/50 border border-transparent hover:bg-white/[0.08] hover:text-white/70',
                      )}
                    >
                      {config && (
                        <config.icon
                          className="w-3.5 h-3.5"
                          style={{ color: active ? config.color : undefined }}
                        />
                      )}
                      <span>{isAll ? 'All' : config!.label}</span>
                      {count > 0 && (
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none',
                            active ? 'bg-white/[0.15] text-white' : 'bg-white/[0.06] text-white/40',
                          )}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Search */}
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search activities..."
                className="w-full sm:w-64 sm:ml-auto"
              />
            </div>
          </div>

          {/* Activity list */}
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <LoadingSpinner size="lg" />
            </div>
          ) : activities.length === 0 ? (
            <GlassPanel>
              <EmptyState
                icon={<ActivityIcon className="w-8 h-8 text-white/40" />}
                title="No activity recorded yet"
                description="Activity from agents, projects, and system events will appear here"
              />
            </GlassPanel>
          ) : filtered.length === 0 ? (
            <GlassPanel>
              <EmptyState
                icon={<ActivityIcon className="w-8 h-8 text-white/40" />}
                title="No matching activities"
                description="Try adjusting your filters or search query"
              />
            </GlassPanel>
          ) : (
            <GlassPanel padding="none" className="p-2">
              {groups.map((group) => (
                <div key={group.label}>
                  <div className="px-2">
                    <DateSeparator label={group.label} />
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((activity) => (
                      <ActivityRow key={activity.id} activity={activity} />
                    ))}
                  </div>
                </div>
              ))}
            </GlassPanel>
          )}

          {/* Footer count */}
          {!isLoading && filtered.length > 0 && (
            <p className="text-xs text-white/30 text-center pb-2">
              Showing {filtered.length} of {activities.length} activities
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
