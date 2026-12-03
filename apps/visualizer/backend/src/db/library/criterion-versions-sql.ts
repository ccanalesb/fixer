/**
 * Every saved version of a criterion — a culling profile, the Forecast or a perspective's rubric — with
 * its full text, when it was saved and what changed.
 *
 * Created by `createLibrarySchema` on every open, so an existing library gains it without a version
 * change; readers tolerate its absence on a read-only connection.
 *
 * `pipeline_setting_version` is the pipeline setting current once the version was saved: a decision made
 * under pipeline setting P was made under the latest version saved at or before P. NULL marks the version
 * a criterion had when its history began, which covers every decision before it.
 */
export const CRITERION_VERSIONS_SQL = `
CREATE TABLE IF NOT EXISTS criterion_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('culling_profile','forecast','perspective')),
    subject TEXT NOT NULL,
    version INTEGER NOT NULL,
    content_json TEXT NOT NULL,
    change TEXT NOT NULL,
    by_fixer INTEGER NOT NULL DEFAULT 0,
    pipeline_setting_version INTEGER,
    created_at TEXT NOT NULL,
    UNIQUE (kind, subject, version)
);
`;
