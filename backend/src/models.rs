use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct GoalRecord {
    pub id: String,
    pub user_id: String,
    pub title: String,
    pub description: String,
    pub situation: String,
    pub status: String,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct TaskRecord {
    pub id: String,
    pub user_id: String,
    pub title: String,
    pub description: String,
    pub date: String,
    pub time_bucket: String,
    pub scheduled_start: Option<String>,
    pub estimated_minutes: i64,
    pub priority: String,
    pub priority_reason: String,
    pub status: String,
    pub position: i64,
    pub goal_id: Option<String>,
    pub recurrence: String,
    pub is_break: i64,
    pub original_date: String,
    pub rollover_count: i64,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct DailyLogRecord {
    pub date: String,
    pub user_id: String,
    pub context_note: String,
    pub available_hours: f64,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct ChatMessageRecord {
    pub id: String,
    pub user_id: String,
    pub date: String,
    pub role: String,
    pub content: String,
    pub actions_json: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SyncPushRequest {
    pub goals: Vec<GoalRecord>,
    pub tasks: Vec<TaskRecord>,
    pub daily_logs: Vec<DailyLogRecord>,
    pub chat_messages: Vec<ChatMessageRecord>,
}

#[derive(Debug, Serialize)]
pub struct SyncPushResponse {
    pub accepted: usize,
    pub server_time: String,
}

#[derive(Debug, Serialize)]
pub struct SyncPullResponse {
    pub server_time: String,
    pub goals: Vec<GoalRecord>,
    pub tasks: Vec<TaskRecord>,
    pub daily_logs: Vec<DailyLogRecord>,
    pub chat_messages: Vec<ChatMessageRecord>,
}
