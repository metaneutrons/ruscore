//! `SQLite` job persistence.

use anyhow::{Context, Result};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use uuid::Uuid;

/// Job status.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum JobStatus {
    /// Waiting in queue.
    Queued,
    /// Currently being processed.
    Processing,
    /// PDF generated successfully.
    Completed,
    /// Processing failed.
    Failed,
}

impl JobStatus {
    fn from_str(s: &str) -> Self {
        match s {
            "queued" => Self::Queued,
            "processing" => Self::Processing,
            "completed" => Self::Completed,
            _ => Self::Failed,
        }
    }
}

/// A conversion job.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Job {
    /// Unique job ID.
    pub id: Uuid,
    /// `MuseScore` URL.
    pub url: String,
    /// SHA-256 hash of the URL (for dedup + cache key).
    pub url_hash: String,
    /// Current status.
    pub status: JobStatus,
    /// Extracted metadata (JSON), populated on completion.
    pub metadata: Option<serde_json::Value>,
    /// Number of pages, populated on completion.
    pub pages: Option<i64>,
    /// PDF binary data, populated on completion.
    #[serde(skip)]
    #[allow(dead_code)]
    pub pdf_data: Option<Vec<u8>>,
    /// Error message if failed.
    pub error: Option<String>,
    /// ISO 8601 creation timestamp.
    pub created_at: String,
    /// ISO 8601 last update timestamp.
    pub updated_at: String,
}

/// Paginated job list response.
#[derive(Debug, Serialize)]
pub struct JobList {
    /// Jobs on this page.
    pub jobs: Vec<Job>,
    /// Total matching jobs.
    pub total: i64,
    /// Current page (1-based).
    pub page: i64,
    /// Items per page.
    pub per_page: i64,
}

/// SQLite-backed job database.
pub struct JobDb {
    conn: Mutex<Connection>,
}

impl JobDb {
    /// Open (or create) the database at the given path.
    pub fn open(path: &str) -> Result<Self> {
        let conn = Connection::open(path).context("failed to open SQLite database")?;
        conn.execute_batch("PRAGMA journal_mode=WAL;")?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                url_hash TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued',
                metadata TEXT,
                pages INTEGER,
                pdf_data BLOB,
                error TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE INDEX IF NOT EXISTS idx_jobs_url_hash ON jobs(url_hash);
            CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
            CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at);

            -- FTS5 full-text search index
            CREATE VIRTUAL TABLE IF NOT EXISTS jobs_fts USING fts5(
                id UNINDEXED,
                url,
                title,
                composer,
                arranger,
                instruments,
                description,
                content='',
                tokenize='unicode61'
            );",
        )
        .context("failed to initialize schema")?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Insert a new queued job. Returns None if `url_hash` already exists.
    pub fn insert(&self, id: Uuid, url: &str, url_hash: &str) -> Result<Option<Job>> {
        let conn = self.conn.lock().unwrap();
        // Check for existing job with same URL hash
        let existing: Option<Job> = conn
            .query_row(
                "SELECT id, url, url_hash, status, metadata, pages, error, created_at, updated_at FROM jobs WHERE url_hash = ?1",
                params![url_hash],
                |row| Ok(row_to_job(row)),
            )
            .ok();

        if let Some(job) = existing {
            return Ok(Some(job));
        }

        conn.execute(
            "INSERT INTO jobs (id, url, url_hash) VALUES (?1, ?2, ?3)",
            params![id.to_string(), url, url_hash],
        )?;
        // Index in FTS
        conn.execute(
            "INSERT INTO jobs_fts (id, url, title, composer, arranger, instruments, description) VALUES (?1, ?2, '', '', '', '', '')",
            params![id.to_string(), url],
        )?;
        Ok(find_job_by_id(&conn, id))
    }

    /// Get a job by ID.
    pub fn get(&self, id: Uuid) -> Result<Option<Job>> {
        let conn = self.conn.lock().unwrap();
        let result = conn.query_row(
            "SELECT id, url, url_hash, status, metadata, pages, error, created_at, updated_at FROM jobs WHERE id = ?1",
            params![id.to_string()],
            |row| Ok(row_to_job(row)),
        );
        match result {
            Ok(job) => Ok(Some(job)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    /// Get the next queued job and mark it as processing.
    pub fn claim_next(&self) -> Result<Option<Job>> {
        let conn = self.conn.lock().unwrap();
        let job: Option<Job> = conn
            .query_row(
                "SELECT id, url, url_hash, status, metadata, pages, error, created_at, updated_at FROM jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1",
                [],
                |row| Ok(row_to_job(row)),
            )
            .ok();

        if let Some(ref job) = job {
            conn.execute(
                "UPDATE jobs SET status = 'processing', updated_at = datetime('now') WHERE id = ?1",
                params![job.id.to_string()],
            )?;
        }
        Ok(job)
    }

    /// Mark a job as completed with metadata and PDF.
    pub fn complete(
        &self,
        id: Uuid,
        metadata: &serde_json::Value,
        pages: i64,
        pdf_data: &[u8],
    ) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        let id_str = id.to_string();
        conn.execute(
            "UPDATE jobs SET status = 'completed', metadata = ?1, pages = ?2, pdf_data = ?3, updated_at = datetime('now') WHERE id = ?4",
            params![metadata.to_string(), pages, pdf_data, id_str],
        )?;
        // Re-index FTS with full metadata
        let title = metadata
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let composer = metadata
            .get("composer")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let arranger = metadata
            .get("arranger")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let instruments = metadata
            .get("instruments")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str())
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .unwrap_or_default();
        let description = metadata
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let url: String =
            conn.query_row("SELECT url FROM jobs WHERE id = ?1", params![id_str], |r| {
                r.get(0)
            })?;
        // Delete old FTS entry and insert updated one
        conn.execute("DELETE FROM jobs_fts WHERE id = ?1", params![id_str])?;
        conn.execute(
            "INSERT INTO jobs_fts (id, url, title, composer, arranger, instruments, description) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id_str, url, title, composer, arranger, instruments, description],
        )?;
        Ok(())
    }

    /// Mark a job as failed.
    pub fn fail(&self, id: Uuid, error: &str) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE jobs SET status = 'failed', error = ?1, updated_at = datetime('now') WHERE id = ?2",
            params![error, id.to_string()],
        )?;
        Ok(())
    }

    /// Get PDF bytes for a completed job.
    pub fn get_pdf(&self, id: Uuid) -> Result<Option<Vec<u8>>> {
        let conn = self.conn.lock().unwrap();
        let result = conn.query_row(
            "SELECT pdf_data FROM jobs WHERE id = ?1 AND status = 'completed'",
            params![id.to_string()],
            |row| row.get(0),
        );
        match result {
            Ok(data) => Ok(data),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    /// Reset stale "processing" jobs back to "queued" (crash recovery on startup).
    pub fn recover_stale(&self) -> Result<usize> {
        let conn = self.conn.lock().unwrap();
        let count = conn.execute(
            "UPDATE jobs SET status = 'queued', updated_at = datetime('now') WHERE status = 'processing'",
            [],
        )?;
        Ok(count)
    }

    /// Reset a failed job back to queued for retry.
    pub fn retry(&self, id: Uuid) -> Result<bool> {
        let conn = self.conn.lock().unwrap();
        let rows = conn.execute(
            "UPDATE jobs SET status = 'queued', error = NULL, updated_at = datetime('now') WHERE id = ?1 AND status = 'failed'",
            params![id.to_string()],
        )?;
        Ok(rows > 0)
    }

    /// Delete a job by ID. Returns true if deleted.
    pub fn delete(&self, id: Uuid) -> Result<bool> {
        let conn = self.conn.lock().unwrap();
        let id_str = id.to_string();
        conn.execute("DELETE FROM jobs_fts WHERE id = ?1", params![id_str])?;
        let rows = conn.execute("DELETE FROM jobs WHERE id = ?1", params![id_str])?;
        Ok(rows > 0)
    }

    /// Delete multiple jobs by ID. Returns count deleted.
    pub fn delete_many(&self, ids: &[Uuid]) -> Result<usize> {
        let conn = self.conn.lock().unwrap();
        let mut deleted = 0;
        for id in ids {
            let id_str = id.to_string();
            conn.execute("DELETE FROM jobs_fts WHERE id = ?1", params![id_str])?;
            deleted += conn.execute("DELETE FROM jobs WHERE id = ?1", params![id_str])?;
        }
        Ok(deleted)
    }

    /// Lightweight FTS5 suggest — returns id, title, composer for typeahead.
    pub fn suggest(&self, query: &str, limit: i64) -> Result<Vec<serde_json::Value>> {
        let conn = self.conn.lock().unwrap();
        let fts_query = format!("{}*", query.replace('"', "\"\""));
        let mut stmt = conn.prepare(
            "SELECT f.id, f.title, f.composer
             FROM jobs_fts f
             WHERE jobs_fts MATCH ?1
             ORDER BY bm25(jobs_fts)
             LIMIT ?2",
        )?;
        let results = stmt
            .query_map(params![fts_query, limit], |row| {
                let id: String = row.get(0)?;
                let title: String = row.get(1)?;
                let composer: String = row.get(2)?;
                Ok(serde_json::json!({"id": id, "title": title, "composer": composer}))
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(results)
    }

    /// Delete jobs older than the given number of hours.
    pub fn cleanup(&self, max_age_hours: i64) -> Result<usize> {
        let conn = self.conn.lock().unwrap();
        let deleted = conn.execute(
            "DELETE FROM jobs WHERE created_at < datetime('now', ?1)",
            params![format!("-{max_age_hours} hours")],
        )?;
        Ok(deleted)
    }

    /// Paginated job list with optional status filter, sorting, and full-text search.
    pub fn list(
        &self,
        page: i64,
        per_page: i64,
        status: Option<&str>,
        sort: Option<&str>,
        order: Option<&str>,
        query: Option<&str>,
    ) -> Result<JobList> {
        let conn = self.conn.lock().unwrap();
        let offset = (page - 1) * per_page;

        let mut conditions = Vec::new();
        let mut bind_values: Vec<String> = Vec::new();

        if let Some(s) = status {
            conditions.push(format!("status = ?{}", bind_values.len() + 1));
            bind_values.push(s.to_string());
        }

        if let Some(q) = query {
            // Use FTS5 with BM25 ranking
            let fts_query = q.replace('"', "\"\""); // escape quotes
            conditions.push(format!(
                "id IN (SELECT id FROM jobs_fts WHERE jobs_fts MATCH ?{})",
                bind_values.len() + 1
            ));
            bind_values.push(fts_query);
        }

        let where_clause = if conditions.is_empty() {
            String::new()
        } else {
            format!("WHERE {}", conditions.join(" AND "))
        };

        let sort_col = match sort {
            Some("title") => "json_extract(metadata, '$.title')",
            Some("composer") => "json_extract(metadata, '$.composer')",
            Some("pages") => "pages",
            Some("status") => "status",
            _ => "created_at",
        };
        let sort_dir = match order {
            Some("asc") => "ASC",
            _ => "DESC",
        };

        let count_sql = format!("SELECT COUNT(*) FROM jobs {where_clause}");
        let list_sql = format!(
            "SELECT id, url, url_hash, status, metadata, pages, error, created_at, updated_at FROM jobs {where_clause} ORDER BY {sort_col} {sort_dir} LIMIT ? OFFSET ?"
        );

        // Build params: bind_values... then per_page, offset
        let total: i64 = {
            let mut stmt = conn.prepare(&count_sql)?;
            let params: Vec<&dyn rusqlite::types::ToSql> = bind_values
                .iter()
                .map(|v| v as &dyn rusqlite::types::ToSql)
                .collect();
            stmt.query_row(params.as_slice(), |row| row.get(0))?
        };

        let mut stmt = conn.prepare(&list_sql)?;
        let mut all_params: Vec<Box<dyn rusqlite::types::ToSql>> = bind_values
            .into_iter()
            .map(|v| Box::new(v) as Box<dyn rusqlite::types::ToSql>)
            .collect();
        all_params.push(Box::new(per_page));
        all_params.push(Box::new(offset));
        let param_refs: Vec<&dyn rusqlite::types::ToSql> =
            all_params.iter().map(std::convert::AsRef::as_ref).collect();

        let jobs = stmt
            .query_map(param_refs.as_slice(), |row| Ok(row_to_job(row)))?
            .collect::<std::result::Result<Vec<_>, _>>()?;

        Ok(JobList {
            jobs,
            total,
            page,
            per_page,
        })
    }
}

fn find_job_by_id(conn: &Connection, id: Uuid) -> Option<Job> {
    conn.query_row(
        "SELECT id, url, url_hash, status, metadata, pages, error, created_at, updated_at FROM jobs WHERE id = ?1",
        params![id.to_string()],
        |row| Ok(row_to_job(row)),
    )
    .ok()
}

fn row_to_job(row: &rusqlite::Row) -> Job {
    let id_str: String = row.get_unwrap(0);
    let metadata_str: Option<String> = row.get_unwrap(4);
    Job {
        id: Uuid::parse_str(&id_str).unwrap_or_default(),
        url: row.get_unwrap(1),
        url_hash: row.get_unwrap(2),
        status: JobStatus::from_str(&row.get_unwrap::<_, String>(3)),
        metadata: metadata_str.and_then(|s| serde_json::from_str(&s).ok()),
        pages: row.get_unwrap(5),
        pdf_data: None, // Never loaded in list/get queries — use get_pdf() instead
        error: row.get_unwrap(6),
        created_at: row.get_unwrap(7),
        updated_at: row.get_unwrap(8),
    }
}
