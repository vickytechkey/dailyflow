mod models;

use axum::{
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use chrono::Utc;
use models::{
    ChatMessageRecord, DailyLogRecord, GoalRecord, SyncPullResponse, SyncPushRequest,
    SyncPushResponse, TaskRecord,
};
use serde::Deserialize;
use sqlx::{sqlite::SqlitePoolOptions, SqlitePool};
use std::net::SocketAddr;
use tower_http::cors::CorsLayer;

#[derive(Clone)]
struct AppState {
    pool: SqlitePool,
    auth_token: String,
}

#[derive(Deserialize)]
struct PullQuery {
    since: Option<String>,
}

fn check_auth(headers: &HeaderMap, expected: &str) -> Result<String, StatusCode> {
    if expected.is_empty() {
        return Ok("default".to_string());
    }
    let header = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if let Some(token) = header.strip_prefix("Bearer ") {
        if token == expected {
            return Ok("default".to_string());
        }
    }
    Err(StatusCode::UNAUTHORIZED)
}

async fn health() -> &'static str {
    "ok"
}

async fn sync_push(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<SyncPushRequest>,
) -> Result<Json<SyncPushResponse>, StatusCode> {
    let user_id = check_auth(&headers, &state.auth_token)?;
    let mut accepted = 0usize;

    for g in payload.goals {
        sqlx::query(
            r#"INSERT INTO goals (id, user_id, title, description, situation, status, created_at, updated_at, deleted_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
               ON CONFLICT(id) DO UPDATE SET
                 title = excluded.title,
                 description = excluded.description,
                 situation = excluded.situation,
                 status = excluded.status,
                 updated_at = excluded.updated_at,
                 deleted_at = excluded.deleted_at
               WHERE excluded.updated_at >= goals.updated_at"#,
        )
        .bind(&g.id).bind(&user_id).bind(&g.title).bind(&g.description)
        .bind(&g.situation).bind(&g.status).bind(&g.created_at)
        .bind(&g.updated_at).bind(&g.deleted_at)
        .execute(&state.pool).await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        accepted += 1;
    }

    for t in payload.tasks {
        sqlx::query(
            r#"INSERT INTO tasks (id, user_id, title, description, date, time_bucket, scheduled_start, estimated_minutes, priority, priority_reason, status, position, goal_id, recurrence, is_break, original_date, rollover_count, created_at, updated_at, deleted_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)
               ON CONFLICT(id) DO UPDATE SET
                 title = excluded.title,
                 description = excluded.description,
                 date = excluded.date,
                 time_bucket = excluded.time_bucket,
                 scheduled_start = excluded.scheduled_start,
                 estimated_minutes = excluded.estimated_minutes,
                 priority = excluded.priority,
                 priority_reason = excluded.priority_reason,
                 status = excluded.status,
                 position = excluded.position,
                 goal_id = excluded.goal_id,
                 recurrence = excluded.recurrence,
                 is_break = excluded.is_break,
                 original_date = excluded.original_date,
                 rollover_count = excluded.rollover_count,
                 updated_at = excluded.updated_at,
                 deleted_at = excluded.deleted_at
               WHERE excluded.updated_at >= tasks.updated_at"#,
        )
        .bind(&t.id).bind(&user_id).bind(&t.title).bind(&t.description)
        .bind(&t.date).bind(&t.time_bucket).bind(&t.scheduled_start)
        .bind(t.estimated_minutes).bind(&t.priority).bind(&t.priority_reason)
        .bind(&t.status).bind(t.position).bind(&t.goal_id).bind(&t.recurrence)
        .bind(t.is_break).bind(&t.original_date).bind(t.rollover_count)
        .bind(&t.created_at).bind(&t.updated_at).bind(&t.deleted_at)
        .execute(&state.pool).await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        accepted += 1;
    }

    for l in payload.daily_logs {
        sqlx::query(
            r#"INSERT INTO daily_logs (date, user_id, context_note, available_hours, updated_at, deleted_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6)
               ON CONFLICT(date, user_id) DO UPDATE SET
                 context_note = excluded.context_note,
                 available_hours = excluded.available_hours,
                 updated_at = excluded.updated_at,
                 deleted_at = excluded.deleted_at
               WHERE excluded.updated_at >= daily_logs.updated_at"#,
        )
        .bind(&l.date).bind(&user_id).bind(&l.context_note)
        .bind(l.available_hours).bind(&l.updated_at).bind(&l.deleted_at)
        .execute(&state.pool).await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        accepted += 1;
    }

    for m in payload.chat_messages {
        sqlx::query(
            r#"INSERT INTO chat_messages (id, user_id, date, role, content, actions_json, created_at, updated_at, deleted_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
               ON CONFLICT(id) DO UPDATE SET
                 content = excluded.content,
                 actions_json = excluded.actions_json,
                 updated_at = excluded.updated_at,
                 deleted_at = excluded.deleted_at
               WHERE excluded.updated_at >= chat_messages.updated_at"#,
        )
        .bind(&m.id).bind(&user_id).bind(&m.date).bind(&m.role)
        .bind(&m.content).bind(&m.actions_json).bind(&m.created_at)
        .bind(&m.updated_at).bind(&m.deleted_at)
        .execute(&state.pool).await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        accepted += 1;
    }

    Ok(Json(SyncPushResponse {
        accepted,
        server_time: Utc::now().to_rfc3339(),
    }))
}

async fn sync_pull(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<PullQuery>,
) -> Result<Json<SyncPullResponse>, StatusCode> {
    let user_id = check_auth(&headers, &state.auth_token)?;
    let since = q.since.unwrap_or_else(|| "1970-01-01T00:00:00Z".to_string());

    let goals = sqlx::query_as::<_, GoalRecord>(
        "SELECT * FROM goals WHERE user_id = ?1 AND updated_at > ?2 ORDER BY updated_at ASC",
    ).bind(&user_id).bind(&since).fetch_all(&state.pool).await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let tasks = sqlx::query_as::<_, TaskRecord>(
        "SELECT * FROM tasks WHERE user_id = ?1 AND updated_at > ?2 ORDER BY updated_at ASC",
    ).bind(&user_id).bind(&since).fetch_all(&state.pool).await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let daily_logs = sqlx::query_as::<_, DailyLogRecord>(
        "SELECT * FROM daily_logs WHERE user_id = ?1 AND updated_at > ?2 ORDER BY updated_at ASC",
    ).bind(&user_id).bind(&since).fetch_all(&state.pool).await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let chat_messages = sqlx::query_as::<_, ChatMessageRecord>(
        "SELECT * FROM chat_messages WHERE user_id = ?1 AND updated_at > ?2 ORDER BY updated_at ASC",
    ).bind(&user_id).bind(&since).fetch_all(&state.pool).await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(SyncPullResponse {
        server_time: Utc::now().to_rfc3339(),
        goals,
        tasks,
        daily_logs,
        chat_messages,
    }))
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt::init();

    std::fs::create_dir_all("data").ok();
    let db_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "sqlite://data/sync.db?mode=rwc".to_string());
    let auth_token = std::env::var("SYNC_AUTH_TOKEN").unwrap_or_default();
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(8080);

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect(&db_url)
        .await
        .expect("Failed to connect to SQLite");

    let init_sql = include_str!("../migrations/001_init.sql");
    sqlx::query(init_sql)
        .execute(&pool)
        .await
        .expect("Failed to run migrations");

    let state = AppState { pool, auth_token };
    let app = Router::new()
        .route("/health", get(health))
        .route("/api/sync/push", post(sync_push))
        .route("/api/sync/pull", get(sync_pull))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("Rust sync backend listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
