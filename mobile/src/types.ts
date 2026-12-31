export type Priority = 'critical' | 'high' | 'medium' | 'low';
export type TimeBucket = 'morning' | 'afternoon' | 'evening' | 'any';
export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'deferred' | 'dropped';
export type Recurrence = 'none' | 'daily' | 'weekdays' | 'weekly';
export type AiProvider = 'google' | 'openai' | 'anthropic';

export interface Goal {
  id: string;
  user_id: string;
  title: string;
  description: string;
  situation: string;
  status: 'active' | 'completed' | 'archived';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string;
  date: string;
  time_bucket: TimeBucket;
  scheduled_start: string | null;
  estimated_minutes: number;
  priority: Priority;
  priority_reason: string;
  status: TaskStatus;
  position: number;
  goal_id: string | null;
  goal_title?: string;
  recurrence: Recurrence;
  is_break: boolean;
  original_date: string;
  rollover_count: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ActionReceipt {
  label: string;
  before: Task[];
  undone?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  receipt?: ActionReceipt;
  created_at: string;
}

export interface DailyLog {
  date: string;
  user_id: string;
  context_note: string;
  available_hours: number;
  updated_at: string;
  deleted_at: string | null;
}

export interface SyncSettings {
  cloudBackupEnabled: boolean;
  serverUrl: string;
  authToken: string;
  lastSyncedAt: string | null;
}

export interface LocalAiConfig {
  activeProvider: AiProvider;
  googleKey: string;
  openaiKey: string;
  anthropicKey: string;
}
