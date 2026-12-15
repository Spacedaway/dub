use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, params};

use crate::contracts::{
    BatchKind, BatchStatus, BatchStep, JournalEntry, PlanStep, RenameFailure, SkipReason, StepRole,
    StepStatus,
};
use crate::drives::Drives;
use crate::platform;

#[derive(Debug, Clone)]
pub struct JournalPath(pub PathBuf);

impl JournalPath {
    pub fn open(&self) -> rusqlite::Result<Connection> {
        let connection = Connection::open(&self.0)?;
        // Every pragma here except journal_mode applies to this connection only.
        connection.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             PRAGMA fullfsync = ON;
             PRAGMA checkpoint_fullfsync = ON;
             PRAGMA foreign_keys = ON;",
        )?;
        migrate(&connection)?;
        Ok(connection)
    }
}

const MIGRATIONS: [&str; 4] = [
    r#"
    CREATE TABLE batches (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('rename', 'undo')),
        undoes_batch_id TEXT REFERENCES batches (id),
        status TEXT NOT NULL CHECK (status IN
            ('running', 'completed', 'stopped', 'interrupted', 'undone', 'partiallyUndone')),
        created_at INTEGER NOT NULL,
        finished_at INTEGER,
        platform TEXT NOT NULL,
        app_version TEXT NOT NULL
    );
    CREATE TABLE steps (
        batch_id TEXT NOT NULL REFERENCES batches (id),
        position INTEGER NOT NULL,
        row_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('direct', 'toTemporary', 'fromTemporary')),
        volume_id TEXT NOT NULL,
        from_path TEXT NOT NULL,
        to_path TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN
            ('planned', 'started', 'done', 'failed', 'undone', 'skipped')),
        size_after INTEGER,
        modified_after_ms INTEGER,
        detail TEXT,
        PRIMARY KEY (batch_id, position)
    );
"#,
    r#"
    ALTER TABLE batches ADD COLUMN plan_id TEXT;
    CREATE UNIQUE INDEX batches_plan_id ON batches (plan_id);
"#,
    r#"
    ALTER TABLE steps RENAME COLUMN size_after TO size;
    ALTER TABLE steps RENAME COLUMN modified_after_ms TO modified_ms;
    ALTER TABLE steps ADD COLUMN group_id TEXT;
    ALTER TABLE steps ADD COLUMN undoes_position INTEGER;
    CREATE TABLE batch_volumes (
        batch_id TEXT NOT NULL REFERENCES batches (id),
        volume_id TEXT NOT NULL,
        mount_point TEXT NOT NULL,
        label TEXT NOT NULL,
        PRIMARY KEY (batch_id, volume_id)
    );
"#,
    r#"
    ALTER TABLE batches ADD COLUMN destination TEXT;
    CREATE TABLE folders (
        batch_id TEXT NOT NULL REFERENCES batches (id),
        position INTEGER NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('created', 'removed')),
        volume_id TEXT NOT NULL,
        path TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('started', 'done')),
        PRIMARY KEY (batch_id, position)
    );
"#,
];

fn migrate(connection: &Connection) -> rusqlite::Result<()> {
    let version: usize = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    for (index, migration) in MIGRATIONS.iter().enumerate().skip(version) {
        let transaction = connection.unchecked_transaction()?;
        transaction.execute_batch(migration)?;
        transaction.pragma_update(None, "user_version", (index + 1) as i64)?;
        transaction.commit()?;
    }
    Ok(())
}

macro_rules! database_text {
    ($type:ty { $($variant:ident => $text:literal),+ $(,)? }) => {
        impl $type {
            pub fn as_text(self) -> &'static str {
                match self { $(Self::$variant => $text),+ }
            }

            pub fn from_text(text: &str) -> Option<Self> {
                match text { $($text => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

database_text!(BatchKind { Rename => "rename", Undo => "undo" });
database_text!(BatchStatus {
    Running => "running",
    Completed => "completed",
    Stopped => "stopped",
    Interrupted => "interrupted",
});
database_text!(FolderAction { Created => "created", Removed => "removed" });
database_text!(StepRole { Direct => "direct", ToTemporary => "toTemporary", FromTemporary => "fromTemporary" });
database_text!(StepStatus {
    Planned => "planned",
    Started => "started",
    Done => "done",
    Failed => "failed",
    Undone => "undone",
    Skipped => "skipped",
});

fn batch_status_from_text(text: &str) -> rusqlite::Result<BatchStatus> {
    match text {
        "undone" | "partiallyUndone" => Ok(BatchStatus::Completed),
        _ => BatchStatus::from_text(text).ok_or_else(|| invalid_text("status", text)),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Fingerprint {
    pub size: u64,
    pub modified_ms: i64,
}

impl Fingerprint {
    pub fn of(path: &Path) -> Option<Self> {
        let metadata = std::fs::symlink_metadata(path).ok()?;
        Some(Self {
            size: metadata.len(),
            modified_ms: metadata
                .modified()
                .ok()
                .map(milliseconds_since_epoch)
                .unwrap_or(0),
        })
    }
}

#[derive(Debug, Clone)]
pub struct JournalStep {
    pub position: u32,
    pub row_id: String,
    pub group_id: String,
    pub role: StepRole,
    pub volume_id: String,
    pub from: String,
    pub to: String,
    pub undoes_position: Option<u32>,
    pub fingerprint: Option<Fingerprint>,
}

impl From<&PlanStep> for JournalStep {
    fn from(step: &PlanStep) -> Self {
        Self {
            position: step.position,
            row_id: step.row_id.clone(),
            group_id: step.group_id.clone(),
            role: step.role,
            volume_id: step.volume_id.clone(),
            from: step.from.clone(),
            to: step.to.clone(),
            undoes_position: None,
            fingerprint: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct RecordedStep {
    pub step: JournalStep,
    pub status: StepStatus,
}

#[derive(Debug, Clone)]
pub struct BatchRecord {
    pub kind: BatchKind,
    pub status: BatchStatus,
    pub destination: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FolderAction {
    Created,
    Removed,
}

#[derive(Debug, Clone)]
pub struct FolderRecord {
    pub volume_id: String,
    pub path: String,
}

pub enum StepOutcome<'a> {
    Done(Option<Fingerprint>),
    Skipped(SkipReason),
    Failed(&'a RenameFailure),
    RolledBack,
}

pub struct NewBatch<'a> {
    pub id: &'a str,
    pub kind: BatchKind,
    pub undoes_batch_id: Option<&'a str>,
    pub plan_id: Option<&'a str>,
    pub destination: Option<&'a str>,
    pub volumes: &'a [BatchVolume],
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BatchVolume {
    pub volume_id: String,
    pub mount_point: String,
    pub label: String,
}

pub fn plan_was_applied(connection: &Connection, plan_id: &str) -> rusqlite::Result<bool> {
    connection.query_row(
        "SELECT EXISTS (SELECT 1 FROM batches WHERE plan_id = ?1)",
        params![plan_id],
        |row| row.get(0),
    )
}

pub fn begin_batch(
    connection: &mut Connection,
    batch: &NewBatch,
    steps: &[JournalStep],
) -> rusqlite::Result<()> {
    let batch_id = batch.id;
    let transaction = connection.transaction()?;
    transaction.execute(
        "INSERT INTO batches (id, kind, undoes_batch_id, plan_id, destination, status, created_at,
                              platform, app_version)
         VALUES (?1, ?2, ?3, ?4, ?5, 'running', ?6, ?7, ?8)",
        params![
            batch_id,
            batch.kind.as_text(),
            batch.undoes_batch_id,
            batch.plan_id,
            batch.destination,
            now_ms(),
            std::env::consts::OS,
            env!("CARGO_PKG_VERSION"),
        ],
    )?;
    for volume in batch.volumes {
        transaction.execute(
            "INSERT INTO batch_volumes (batch_id, volume_id, mount_point, label) VALUES (?1, ?2, ?3, ?4)",
            params![batch_id, volume.volume_id, volume.mount_point, volume.label],
        )?;
    }
    {
        let mut insert = transaction.prepare(
            "INSERT INTO steps (batch_id, position, row_id, group_id, role, volume_id, from_path, to_path,
                                undoes_position, size, modified_ms, status)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        )?;
        for step in steps {
            let status = if step.position == 1 {
                StepStatus::Started
            } else {
                StepStatus::Planned
            };
            insert.execute(params![
                batch_id,
                step.position,
                step.row_id,
                step.group_id,
                step.role.as_text(),
                step.volume_id,
                step.from,
                step.to,
                step.undoes_position,
                step.fingerprint.map(|fingerprint| fingerprint.size as i64),
                step.fingerprint.map(|fingerprint| fingerprint.modified_ms),
                status.as_text(),
            ])?;
        }
    }
    transaction.commit()
}

pub fn record_step(
    connection: &mut Connection,
    batch_id: &str,
    position: u32,
    outcome: StepOutcome,
    next_position: Option<u32>,
) -> rusqlite::Result<()> {
    let transaction = connection.transaction()?;
    match outcome {
        StepOutcome::Done(fingerprint) => {
            set_step_done(&transaction, batch_id, position, fingerprint)?;
        }
        StepOutcome::Skipped(reason) => {
            transaction.execute(
                "UPDATE steps SET status = 'skipped', detail = ?3 WHERE batch_id = ?1 AND position = ?2",
                params![batch_id, position, serde_json::to_string(&reason).unwrap_or_default()],
            )?;
        }
        StepOutcome::Failed(failure) => {
            transaction.execute(
                "UPDATE steps SET status = 'failed', detail = ?3 WHERE batch_id = ?1 AND position = ?2",
                params![batch_id, position, serde_json::to_string(failure).unwrap_or_default()],
            )?;
        }
        StepOutcome::RolledBack => {
            transaction.execute(
                "UPDATE steps SET status = 'skipped', detail = '\"rolledBack\"' WHERE batch_id = ?1 AND position = ?2",
                params![batch_id, position],
            )?;
            set_original_status(&transaction, batch_id, position, StepStatus::Done)?;
        }
    }
    if let Some(next_position) = next_position {
        set_step_status(&transaction, batch_id, next_position, StepStatus::Started)?;
    }
    transaction.commit()
}

pub fn set_step_status(
    connection: &Connection,
    batch_id: &str,
    position: u32,
    status: StepStatus,
) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE steps SET status = ?3 WHERE batch_id = ?1 AND position = ?2",
        params![batch_id, position, status.as_text()],
    )?;
    Ok(())
}

fn set_step_done(
    connection: &Connection,
    batch_id: &str,
    position: u32,
    fingerprint: Option<Fingerprint>,
) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE steps SET status = 'done', size = COALESCE(?3, size), modified_ms = COALESCE(?4, modified_ms)
         WHERE batch_id = ?1 AND position = ?2",
        params![
            batch_id,
            position,
            fingerprint.map(|fingerprint| fingerprint.size as i64),
            fingerprint.map(|fingerprint| fingerprint.modified_ms),
        ],
    )?;
    set_original_status(connection, batch_id, position, StepStatus::Undone)
}

fn set_original_status(
    connection: &Connection,
    undo_id: &str,
    position: u32,
    status: StepStatus,
) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE steps SET status = ?3
         WHERE batch_id = (SELECT undoes_batch_id FROM batches WHERE id = ?1)
           AND position = (SELECT undoes_position FROM steps WHERE batch_id = ?1 AND position = ?2)",
        params![undo_id, position, status.as_text()],
    )?;
    Ok(())
}

pub fn begin_folder_action(
    connection: &Connection,
    batch_id: &str,
    action: FolderAction,
    volume_id: &str,
    path: &Path,
) -> rusqlite::Result<u32> {
    connection.query_row(
        "INSERT INTO folders (batch_id, position, action, volume_id, path, status)
         VALUES (?1, (SELECT COALESCE(MAX(position), 0) + 1 FROM folders WHERE batch_id = ?1),
                 ?2, ?3, ?4, 'started')
         RETURNING position",
        params![
            batch_id,
            action.as_text(),
            volume_id,
            path.to_string_lossy()
        ],
        |row| row.get(0),
    )
}

pub fn finish_folder_action(
    connection: &Connection,
    batch_id: &str,
    position: u32,
    happened: bool,
) -> rusqlite::Result<()> {
    let statement = if happened {
        "UPDATE folders SET status = 'done' WHERE batch_id = ?1 AND position = ?2"
    } else {
        "DELETE FROM folders WHERE batch_id = ?1 AND position = ?2"
    };
    connection.execute(statement, params![batch_id, position])?;
    Ok(())
}

pub fn load_folders(
    connection: &Connection,
    batch_id: &str,
    action: FolderAction,
) -> rusqlite::Result<Vec<FolderRecord>> {
    let mut query = connection.prepare(
        "SELECT volume_id, path FROM folders
         WHERE batch_id = ?1 AND action = ?2 AND status = 'done' ORDER BY position",
    )?;
    let rows = query.query_map(params![batch_id, action.as_text()], |row| {
        Ok(FolderRecord {
            volume_id: row.get(0)?,
            path: row.get(1)?,
        })
    })?;
    rows.collect()
}

pub fn finish_batch(
    connection: &Connection,
    batch_id: &str,
    status: BatchStatus,
) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE batches SET status = ?2, finished_at = ?3 WHERE id = ?1",
        params![batch_id, status.as_text(), now_ms()],
    )?;
    Ok(())
}

pub fn load_batch(
    connection: &Connection,
    batch_id: &str,
) -> rusqlite::Result<Option<BatchRecord>> {
    connection
        .query_row(
            "SELECT kind, status, destination FROM batches WHERE id = ?1",
            params![batch_id],
            |row| {
                let kind: String = row.get(0)?;
                let status: String = row.get(1)?;
                let destination: Option<String> = row.get(2)?;
                Ok((kind, status, destination))
            },
        )
        .optional()?
        .map(|(kind, status, destination)| {
            Ok(BatchRecord {
                kind: BatchKind::from_text(&kind).ok_or_else(|| invalid_text("kind", &kind))?,
                status: batch_status_from_text(&status)?,
                destination,
            })
        })
        .transpose()
}

pub fn load_batch_volumes(
    connection: &Connection,
    batch_id: &str,
) -> rusqlite::Result<Vec<BatchVolume>> {
    let mut query = connection.prepare(
        "SELECT volume_id, mount_point, label FROM batch_volumes WHERE batch_id = ?1 ORDER BY volume_id",
    )?;
    let rows = query.query_map(params![batch_id], |row| {
        Ok(BatchVolume {
            volume_id: row.get(0)?,
            mount_point: row.get(1)?,
            label: row.get(2)?,
        })
    })?;
    rows.collect()
}

pub fn load_steps(connection: &Connection, batch_id: &str) -> rusqlite::Result<Vec<RecordedStep>> {
    let mut query = connection.prepare(
        "SELECT position, row_id, COALESCE(group_id, row_id), role, volume_id, from_path, to_path,
                status, size, modified_ms, undoes_position
         FROM steps WHERE batch_id = ?1 ORDER BY position",
    )?;
    let rows = query.query_map(params![batch_id], |row| {
        let role: String = row.get(3)?;
        let status: String = row.get(7)?;
        let size: Option<i64> = row.get(8)?;
        let modified_ms: Option<i64> = row.get(9)?;
        Ok(RecordedStep {
            step: JournalStep {
                position: row.get(0)?,
                row_id: row.get(1)?,
                group_id: row.get(2)?,
                role: StepRole::from_text(&role).ok_or_else(|| invalid_text("role", &role))?,
                volume_id: row.get(4)?,
                from: row.get(5)?,
                to: row.get(6)?,
                undoes_position: row.get(10)?,
                fingerprint: size
                    .zip(modified_ms)
                    .map(|(size, modified_ms)| Fingerprint {
                        size: size as u64,
                        modified_ms,
                    }),
            },
            status: StepStatus::from_text(&status)
                .ok_or_else(|| invalid_text("status", &status))?,
        })
    })?;
    rows.collect()
}

pub fn history(connection: &Connection, limit: u32) -> rusqlite::Result<Vec<JournalEntry>> {
    let mut query = connection.prepare(
        "SELECT b.id, b.created_at, b.finished_at, b.status,
                SUM(s.role != 'toTemporary'),
                SUM(s.role != 'toTemporary' AND s.status = 'done'),
                SUM(s.role != 'toTemporary' AND s.status = 'undone'),
                SUM(s.status = 'done'),
                SUM(s.status = 'undone'),
                SUM(s.status IN ('planned', 'started', 'failed')),
                (SELECT f.detail FROM steps f WHERE f.batch_id = b.id AND f.status = 'failed'
                 ORDER BY f.position DESC LIMIT 1)
         FROM batches b JOIN steps s ON s.batch_id = b.id
         WHERE b.kind = 'rename'
         GROUP BY b.id
         ORDER BY b.created_at DESC, b.id DESC
         LIMIT ?1",
    )?;
    let mut drives =
        connection.prepare("SELECT label FROM batch_volumes WHERE batch_id = ?1 ORDER BY label")?;
    let rows = query.query_map(params![limit], |row| {
        let batch_id: String = row.get(0)?;
        let status = batch_status_from_text(&row.get::<_, String>(3)?)?;
        let done_steps: u32 = row.get(7)?;
        let undone_steps: u32 = row.get(8)?;
        let pending_steps: u32 = row.get(9)?;
        let stopped_part_way = matches!(status, BatchStatus::Stopped | BatchStatus::Interrupted);
        Ok(JournalEntry {
            drives: drives
                .query_map(params![batch_id], |label| label.get(0))?
                .collect::<rusqlite::Result<_>>()?,
            batch_id,
            created_at: row.get(1)?,
            finished_at: row.get(2)?,
            status,
            total_files: row.get(4)?,
            renamed_files: row.get(5)?,
            undone_files: row.get(6)?,
            stop_reason: row
                .get::<_, Option<String>>(10)?
                .and_then(|detail| serde_json::from_str(&detail).ok()),
            can_undo: status != BatchStatus::Running && done_steps > 0,
            can_resume: stopped_part_way && undone_steps == 0 && pending_steps > 0,
        })
    })?;
    rows.collect()
}

pub fn batch_steps(connection: &Connection, batch_id: &str) -> rusqlite::Result<Vec<BatchStep>> {
    Ok(load_steps(connection, batch_id)?
        .into_iter()
        .map(|recorded| BatchStep {
            position: recorded.step.position,
            row_id: recorded.step.row_id,
            role: recorded.step.role,
            from: recorded.step.from,
            to: recorded.step.to,
            status: recorded.status,
        })
        .collect())
}

pub fn recover(journal: &JournalPath) -> rusqlite::Result<()> {
    let mut connection = journal.open()?;
    let running: Vec<String> = connection
        .prepare("SELECT id FROM batches WHERE status = 'running'")?
        .query_map([], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;

    for batch_id in running {
        let mut drives = Drives::find_available(&load_batch_volumes(&connection, &batch_id)?);
        interrupt_batch(&mut connection, &batch_id, &mut drives)?;
    }

    let unsettled_folders: Vec<String> = connection
        .prepare("SELECT DISTINCT batch_id FROM folders WHERE status = 'started'")?
        .query_map([], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for batch_id in unsettled_folders {
        let mut drives = Drives::find_available(&load_batch_volumes(&connection, &batch_id)?);
        settle_started_folders(&connection, &batch_id, &mut drives)?;
    }
    Ok(())
}

pub fn interrupt_batch(
    connection: &mut Connection,
    batch_id: &str,
    drives: &mut Drives,
) -> rusqlite::Result<()> {
    let transaction = connection.transaction()?;
    settle_started_steps(&transaction, batch_id, drives)?;
    settle_started_folders(&transaction, batch_id, drives)?;
    finish_batch(&transaction, batch_id, BatchStatus::Interrupted)?;
    transaction.commit()
}

pub fn restart_batch(
    connection: &mut Connection,
    batch_id: &str,
    first_position: u32,
) -> rusqlite::Result<()> {
    let transaction = connection.transaction()?;
    transaction.execute(
        "UPDATE batches SET status = 'running', finished_at = NULL WHERE id = ?1",
        params![batch_id],
    )?;
    transaction.execute(
        "UPDATE steps SET status = 'planned', detail = NULL WHERE batch_id = ?1 AND status = 'failed'",
        params![batch_id],
    )?;
    set_step_status(&transaction, batch_id, first_position, StepStatus::Started)?;
    transaction.commit()
}

pub fn settle_batch_and_its_undo_batches(
    connection: &mut Connection,
    batch_id: &str,
    drives: &mut Drives,
) -> rusqlite::Result<()> {
    let transaction = connection.transaction()?;
    settle_started_steps(&transaction, batch_id, drives)?;
    settle_started_folders(&transaction, batch_id, drives)?;
    let unsettled_undo_batches: Vec<String> = transaction
        .prepare(
            "SELECT id FROM batches b WHERE undoes_batch_id = ?1
               AND (EXISTS (SELECT 1 FROM steps s WHERE s.batch_id = b.id AND s.status = 'started')
                 OR EXISTS (SELECT 1 FROM folders f WHERE f.batch_id = b.id AND f.status = 'started'))",
        )?
        .query_map(params![batch_id], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for undo_id in unsettled_undo_batches {
        let mut undo_drives = Drives::find_available(&load_batch_volumes(&transaction, &undo_id)?);
        settle_started_steps(&transaction, &undo_id, &mut undo_drives)?;
        settle_started_folders(&transaction, &undo_id, &mut undo_drives)?;
    }
    transaction.commit()
}

fn settle_started_steps(
    connection: &Connection,
    batch_id: &str,
    drives: &mut Drives,
) -> rusqlite::Result<()> {
    for recorded in load_steps(connection, batch_id)? {
        if recorded.status != StepStatus::Started {
            continue;
        }
        let step = &recorded.step;
        let from = drives.translate(&step.volume_id, &step.from);
        let to = drives.translate(&step.volume_id, &step.to);
        if !drives.holds(&step.volume_id, &from) {
            continue;
        }
        match (
            platform::path_present(Path::new(&from)),
            platform::path_present(Path::new(&to)),
        ) {
            (true, false) => {
                set_step_status(connection, batch_id, step.position, StepStatus::Planned)?;
                set_original_status(connection, batch_id, step.position, StepStatus::Done)?;
            }
            (false, true) => set_step_done(
                connection,
                batch_id,
                step.position,
                Fingerprint::of(Path::new(&to)),
            )?,
            (true, true) | (false, false) => {}
        }
    }
    Ok(())
}

fn settle_started_folders(
    connection: &Connection,
    batch_id: &str,
    drives: &mut Drives,
) -> rusqlite::Result<()> {
    let started: Vec<(u32, String, String, String)> = connection
        .prepare(
            "SELECT position, action, volume_id, path FROM folders
             WHERE batch_id = ?1 AND status = 'started'",
        )?
        .query_map(params![batch_id], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    for (position, action, volume_id, path) in started {
        let action =
            FolderAction::from_text(&action).ok_or_else(|| invalid_text("action", &action))?;
        let path = drives.translate(&volume_id, &path);
        if !drives.holds(&volume_id, &path) {
            continue;
        }
        let present = platform::path_present(Path::new(&path));
        let happened = match action {
            FolderAction::Created => present,
            FolderAction::Removed => !present,
        };
        finish_folder_action(connection, batch_id, position, happened)?;
    }
    Ok(())
}

pub fn milliseconds_since_epoch(time: SystemTime) -> i64 {
    time.duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn now_ms() -> i64 {
    milliseconds_since_epoch(SystemTime::now())
}

fn invalid_text(column: &str, text: &str) -> rusqlite::Error {
    rusqlite::Error::InvalidColumnType(0, format!("{column} = {text}"), rusqlite::types::Type::Text)
}
