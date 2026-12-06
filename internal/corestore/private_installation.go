package corestore

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"piwork/internal/safefs"
)

const installationOwnerKey = "installation_owner"

var ErrPrivateOwner = errors.New("CORE_PRIVATE_OWNER_UNCONFIRMED: preserve the old installation and resolve Work ownership before upgrading")

// schema.sql and schema-objects.json describe the old supported generation.
// V2 retains the audit references and removes the file-job login foreign key.
func privateSchema(schema string) string {
	schema = strings.Replace(schema, "session_id TEXT NOT NULL REFERENCES login_sessions(id)", "session_id TEXT NOT NULL", 1)
	return strings.Replace(schema, "CHECK(schema_version=1)", "CHECK(schema_version=2)", 1)
}

func (s *Store) OwnerID() string { return s.ownerID }

func ensurePrivateInstallation(ctx context.Context, root *safefs.Root, marker *Marker, fault func(string) error) (string, error) {
	var owner string
	var databaseVersion int
	err := inspectStoredDatabase(ctx, root, DatabaseName, fault, func(db *sql.DB) error {
		if err := db.QueryRowContext(ctx, "SELECT schema_version FROM go_core_metadata WHERE id=1").Scan(&databaseVersion); err != nil {
			return ErrUnsupported
		}
		verified := *marker
		// A committed upgrade can outlive the old marker if startup was
		// interrupted before the atomically published marker was replaced.
		if databaseVersion == privateSchemaVersion && marker.SchemaVersion == SchemaVersion {
			verified.SchemaVersion = privateSchemaVersion
		}
		if err := verifyConnection(ctx, db, verified); err != nil {
			return err
		}
		var err error
		if databaseVersion == privateSchemaVersion {
			owner, err = readInstallationOwner(ctx, db)
		} else {
			owner, err = identifyLegacyOwner(ctx, db)
		}
		return err
	})
	if err != nil {
		return "", err
	}
	if databaseVersion == SchemaVersion {
		db, err := openDatabase(root, DatabaseName, false, false)
		if err != nil {
			return "", ErrStorage
		}
		owner, err = upgradePrivateSchema(ctx, db, *marker, owner, fault)
		closeErr := db.Close()
		if err != nil || closeErr != nil {
			return "", errors.Join(err, closeErr)
		}
		if fault != nil {
			if err := fault("after-private-upgrade-commit"); err != nil {
				return "", err
			}
		}
	}
	if marker.SchemaVersion == SchemaVersion {
		updated := *marker
		updated.SchemaVersion = privateSchemaVersion
		if err := verifyStoredDatabase(ctx, root, DatabaseName, updated, nil); err != nil {
			return "", err
		}
		if err := writeMarker(root, updated); err != nil {
			return "", err
		}
		*marker = updated
	}
	return owner, nil
}

func readInstallationOwner(ctx context.Context, db *sql.DB) (string, error) {
	var owner string
	err := db.QueryRowContext(ctx, `SELECT users.id
		FROM control_metadata JOIN users ON users.id=json_extract(control_metadata.value_json, '$')
		WHERE control_metadata.key=? AND users.enabled=1 AND users.role='admin'`, installationOwnerKey).Scan(&owner)
	if err != nil || owner == "" {
		return "", ErrPrivateOwner
	}
	return owner, nil
}

func identifyLegacyOwner(ctx context.Context, db *sql.DB) (string, error) {
	var total, enabled int
	var owner string
	err := db.QueryRowContext(ctx, `SELECT COUNT(*), COUNT(CASE WHEN role='admin' AND enabled=1 THEN 1 END),
		COALESCE(MAX(CASE WHEN role='admin' AND enabled=1 THEN id END),'') FROM users`).Scan(&total, &enabled, &owner)
	if err != nil || (total != 0 && enabled != 1) {
		return "", ErrPrivateOwner
	}
	// Schema 1 archives inherit ownership from their source record.
	var mismatch bool
	err = db.QueryRowContext(ctx, `SELECT EXISTS(
		SELECT 1 FROM (
			SELECT owner_user_id AS owner FROM works
			UNION ALL SELECT owner_user_id FROM secret_refs WHERE owner_user_id IS NOT NULL
			UNION ALL SELECT owner_user_id FROM snapshot_jobs
			UNION ALL SELECT owner_user_id FROM snapshot_packages
			UNION ALL SELECT owner_user_id FROM snapshot_transfers
			UNION ALL SELECT owner_user_id FROM work_import_names
			UNION ALL SELECT owner_user_id FROM work_file_jobs
			UNION ALL SELECT actor_id FROM pi_package_uploads WHERE scope_kind='work' AND actor_id<>'work-agent:'||work_id
			UNION ALL SELECT actor_id FROM pi_package_jobs WHERE scope_kind='work' AND actor_id<>'work-agent:'||work_id
			UNION ALL SELECT json_extract(value_json,'$.ownerUserId') FROM control_metadata
					WHERE key GLOB 'log_task_*' OR key GLOB 'log_source_*'
				OR key GLOB 'log_idem_*' OR key GLOB 'log_item_*' OR key GLOB 'log_result_*'
				UNION ALL SELECT json_extract(source.value_json,'$.ownerUserId')
					FROM control_metadata AS archive
					LEFT JOIN control_metadata AS source
						ON source.key='log_source_' || replace(json_extract(archive.value_json,'$.sourceId'),'-','')
						AND archive.key='log_archive_' || replace(json_extract(archive.value_json,'$.sourceId'),'-','')
						AND json_extract(source.value_json,'$.sourceId')=json_extract(archive.value_json,'$.sourceId')
						AND json_extract(source.value_json,'$.installationId')=(SELECT installation_id FROM go_core_metadata WHERE id=1)
					WHERE archive.key GLOB 'log_archive_*'
		) WHERE owner IS NULL OR owner='' OR owner<>?
	)`, owner).Scan(&mismatch)
	if err != nil || mismatch {
		return "", ErrPrivateOwner
	}
	if err := verifyPrivateReferences(ctx, db); err != nil {
		return "", err
	}
	return owner, nil
}

type privateQuery interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func verifyPrivateReferences(ctx context.Context, db privateQuery) error {
	var invalid bool
	if err := db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check)").Scan(&invalid); err != nil || invalid {
		return ErrPrivateOwner
	}
	return nil
}

func setInstallationOwner(ctx context.Context, tx *sql.Tx, owner string) error {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if owner == "" {
		id, err := newIdentity()
		if err != nil {
			return ErrStorage
		}
		owner = "user-" + strings.TrimPrefix(id, "installation-")
		if _, err := tx.ExecContext(ctx, `INSERT INTO users(id,account,password_digest,role,enabled,created_at,updated_at)
			VALUES(?,'owner','retired','admin',1,?,?)`, owner, now, now); err != nil {
			return ErrStorage
		}
	}
	encoded, err := json.Marshal(owner)
	if err != nil {
		return ErrStorage
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO control_metadata(key,value_json,updated_at) VALUES(?,?,?)`, installationOwnerKey, string(encoded), now)
	return err
}

func upgradePrivateSchema(ctx context.Context, db *sql.DB, marker Marker, owner string, fault func(string) error) (string, error) {
	conn, err := db.Conn(ctx)
	if err != nil {
		return "", ErrStorage
	}
	defer conn.Close()
	// Rebuild the file table without cascading deletion into its dependent
	// records. The transaction checks all relationships before committing.
	if _, err := conn.ExecContext(ctx, "PRAGMA foreign_keys=OFF"); err != nil {
		return "", ErrStorage
	}
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return "", ErrStorage
	}
	defer tx.Rollback()
	fileTable := strings.Replace(privateSchema(expectedSchema()["work_file_jobs"]), "CREATE TABLE work_file_jobs", "CREATE TABLE work_file_jobs_upgrade", 1)
	statements := []string{
		fileTable,
		"INSERT INTO work_file_jobs_upgrade SELECT * FROM work_file_jobs",
		"DROP TABLE work_file_jobs",
		"ALTER TABLE work_file_jobs_upgrade RENAME TO work_file_jobs",
		expectedSchema()["work_file_jobs_active_work"],
		expectedSchema()["work_file_jobs_active_user"],
		expectedSchema()["work_file_jobs_cleaned_at"],
		expectedSchema()["work_file_one_mutation"],
		"DROP TABLE go_core_metadata",
		privateSchema(expectedSchema()["go_core_metadata"]),
		"UPDATE users SET password_digest='retired'",
		"UPDATE login_sessions SET revoked_at=COALESCE(revoked_at,created_at)",
		"PRAGMA user_version=2",
	}
	for _, statement := range statements {
		if _, err := tx.ExecContext(ctx, statement); err != nil {
			return "", ErrStorage
		}
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO go_core_metadata(id,format,schema_version,installation_id) VALUES(1,?,?,?)",
		marker.Format, privateSchemaVersion, marker.InstallationID); err != nil {
		return "", ErrStorage
	}
	if err := setInstallationOwner(ctx, tx, owner); err != nil {
		return "", ErrStorage
	}
	if err := verifyPrivateReferences(ctx, tx); err != nil {
		return "", err
	}
	if fault != nil {
		if err := fault("before-private-upgrade-commit"); err != nil {
			return "", err
		}
	}
	if err := tx.Commit(); err != nil {
		return "", ErrStorage
	}
	if err := conn.Close(); err != nil {
		return "", ErrStorage
	}
	return readInstallationOwner(ctx, db)
}
