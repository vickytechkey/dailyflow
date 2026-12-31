import { Goal, SyncSettings, Task } from './types';

export async function pushSync(
  settings: SyncSettings,
  goals: Goal[],
  tasks: Task[]
): Promise<{ ok: boolean; serverTime?: string; error?: string }> {
  if (!settings.cloudBackupEnabled) return { ok: true };
  if (!settings.serverUrl) return { ok: false, error: 'Missing server URL' };
  try {
    const res = await fetch(`${settings.serverUrl.replace(/\/$/, '')}/api/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(settings.authToken ? { Authorization: `Bearer ${settings.authToken}` } : {}),
      },
      body: JSON.stringify({ goals, tasks, daily_logs: [], chat_messages: [] }),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, serverTime: data.server_time };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function pullSync(
  settings: SyncSettings,
  forceFull = false
): Promise<{ ok: boolean; goals?: Goal[]; tasks?: Task[]; serverTime?: string; error?: string }> {
  if (!settings.cloudBackupEnabled || !settings.serverUrl) return { ok: false, error: 'Cloud backup disabled' };
  try {
    const since = encodeURIComponent(
      forceFull ? '1970-01-01T00:00:00Z' : settings.lastSyncedAt || '1970-01-01T00:00:00Z'
    );
    const res = await fetch(`${settings.serverUrl.replace(/\/$/, '')}/api/sync/pull?since=${since}`, {
      headers: settings.authToken ? { Authorization: `Bearer ${settings.authToken}` } : {},
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, goals: data.goals, tasks: data.tasks, serverTime: data.server_time };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}
