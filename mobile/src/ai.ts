import { LocalAiConfig, Priority, Task, TimeBucket } from './types';

export interface PriorityResult {
  priority: Priority;
  reason: string;
  estimatedMinutes: number;
  bucket: TimeBucket;
}

export function localPrioritize(title: string, context: string): PriorityResult {
  const t = `${title} ${context}`.toLowerCase();
  if (/urgent|critical|deadline|bug|fix|ship|api|launch|prod/.test(t)) {
    return { priority: 'critical', reason: 'AI: High urgency or impact detected', estimatedMinutes: 60, bucket: 'morning' };
  }
  if (/review|call|meeting|standup|plan|design|interview/.test(t)) {
    return { priority: 'high', reason: 'AI: Needs focused attention today', estimatedMinutes: 30, bucket: 'morning' };
  }
  if (/clean|draft|later|read|organize|email/.test(t)) {
    return { priority: 'low', reason: 'AI: Flexible task, fits evening', estimatedMinutes: 15, bucket: 'evening' };
  }
  return { priority: 'medium', reason: 'AI: Balanced priority for today', estimatedMinutes: 30, bucket: 'afternoon' };
}

export function localGoalBreakdown(goalTitle: string, situation: string): Array<{ title: string; priority: Priority; estimatedMinutes: number; bucket: TimeBucket }> {
  const clean = goalTitle.trim() || 'Your Goal';
  const short = /2 hour|busy|tired|tight/.test(situation.toLowerCase());
  return [
    { title: `Define scope & first step for "${clean}"`, priority: 'critical', estimatedMinutes: short ? 15 : 30, bucket: 'morning' },
    { title: `Build core milestone for "${clean}"`, priority: 'high', estimatedMinutes: short ? 30 : 60, bucket: 'afternoon' },
    { title: `Verify & wrap up "${clean}"`, priority: 'medium', estimatedMinutes: short ? 15 : 25, bucket: 'evening' },
  ];
}

export interface AiAttachment {
  name: string;
  mimeType: string;
  base64?: string;
}

export async function callDirectAi(
  config: LocalAiConfig,
  prompt: string,
  model?: string,
  thinkingEffort?: 'off' | 'low' | 'medium' | 'high',
  attachments?: AiAttachment[]
): Promise<{ text: string | null; error?: string }> {
  // Calls AI providers DIRECTLY from the mobile device. Keys NEVER go to the Rust backend.
  try {
    if (config.activeProvider === 'google' && config.googleKey) {
      const m = model || 'gemini-2.5-flash-lite';
      const budget =
        thinkingEffort === 'high' ? 8192 : thinkingEffort === 'medium' ? 2048 : thinkingEffort === 'low' ? 512 : 0;
      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      if (attachments?.length) {
        for (const a of attachments) {
          if (a.base64) {
            parts.push({ inlineData: { mimeType: a.mimeType, data: a.base64 } });
          } else {
            parts.push({ text: `[Attached file: ${a.name} (${a.mimeType})]` });
          }
        }
      }
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(config.googleKey.trim())}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { thinkingConfig: { thinkingBudget: budget } },
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        return { text: null, error: data?.error?.message || `HTTP ${res.status}` };
      }
      return { text: data?.candidates?.[0]?.content?.parts?.[0]?.text ?? null };
    }
    if (config.activeProvider === 'openai' && config.openaiKey) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.openaiKey}` },
        body: JSON.stringify({ model: model || 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }] }),
      });
      const data = await res.json();
      if (!res.ok) return { text: null, error: data?.error?.message || `HTTP ${res.status}` };
      return { text: data?.choices?.[0]?.message?.content ?? null };
    }
    if (config.activeProvider === 'anthropic' && config.anthropicKey) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.anthropicKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: model || 'claude-3-5-haiku-latest',
          max_tokens: 300,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const data = await res.json();
      if (!res.ok) return { text: null, error: data?.error?.message || `HTTP ${res.status}` };
      return { text: data?.content?.[0]?.text ?? null };
    }
    return { text: null, error: 'No API key configured for the active provider.' };
  } catch (err) {
    return { text: null, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export function applyChatCommand(
  input: string,
  tasks: Task[],
  dateStr: string
): { reply: string; nextTasks: Task[]; label: string } {
  const lower = input.toLowerCase();
  const nextTasks = tasks.map((t) => ({ ...t }));
  const now = new Date().toISOString();

  if (lower.includes('reorder')) {
    const order: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    nextTasks.sort((a, b) => order[a.priority] - order[b.priority]);
    nextTasks.forEach((t, i) => { t.position = i; t.updated_at = now; });
    return { reply: 'I reordered your tasks by priority (critical → low).', nextTasks, label: 'Reordered by priority' };
  }
  if (lower.includes('done') || lower.includes('mark')) {
    const target = nextTasks.find((t) => !t.deleted_at && t.status !== 'done' && !t.is_break);
    if (target) {
      target.status = 'done';
      target.updated_at = now;
      return { reply: `Marked "${target.title}" as done.`, nextTasks, label: `Completed: ${target.title}` };
    }
  }
  if (lower.includes('delete') || lower.includes('remove')) {
    const target = nextTasks.find((t) => !t.deleted_at && !t.is_break);
    if (target) {
      target.deleted_at = now;
      target.updated_at = now;
      return { reply: `Soft-deleted "${target.title}" (recoverable in Trash).`, nextTasks, label: `Soft-deleted: ${target.title}` };
    }
  }
  if (lower.includes('morning') || lower.includes('afternoon') || lower.includes('evening')) {
    const bucket: TimeBucket = lower.includes('morning') ? 'morning' : lower.includes('evening') ? 'evening' : 'afternoon';
    const target = nextTasks.find((t) => !t.deleted_at && !t.is_break);
    if (target) {
      target.time_bucket = bucket;
      target.updated_at = now;
      return { reply: `Scheduled "${target.title}" to ${bucket}.`, nextTasks, label: `Moved to ${bucket}: ${target.title}` };
    }
  }
  const newTask: Task = {
    id: `t-${Date.now()}`,
    user_id: 'default',
    title: input.trim(),
    description: '',
    date: dateStr,
    time_bucket: 'afternoon',
    scheduled_start: null,
    estimated_minutes: 30,
    priority: 'medium',
    priority_reason: 'Added via AI Chat',
    status: 'todo',
    position: nextTasks.length,
    goal_id: null,
    recurrence: 'none',
    is_break: false,
    original_date: dateStr,
    rollover_count: 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  nextTasks.push(newTask);
  return { reply: `Added "${input.trim()}" to your afternoon plan.`, nextTasks, label: `Created: ${input.trim()}` };
}
