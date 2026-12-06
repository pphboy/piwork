package corestore

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestPrivateInstallationOwnerSurvivesRestart(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	options := Options{Directory: dir, PrivateInstallation: true}
	store, err := Open(ctx, options)
	if err != nil {
		t.Fatal(err)
	}
	owner := store.OwnerID()
	if owner == "" {
		t.Fatal("installation has no owner")
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(ctx, options)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	if reopened.OwnerID() != owner {
		t.Fatal("owner changed across restart")
	}
}

func TestPrivateUpgradeReadsCommittedWAL(t *testing.T) {
	directory, installation := walStoreFixture(t)
	store, err := Open(context.Background(), Options{Directory: directory, PrivateInstallation: true})
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	assertWALValue(t, store, installation)
	if store.OwnerID() == "" {
		t.Fatal("WAL upgrade did not record an owner")
	}
}

func TestPrivateUpgradeKeepsFileJournalAndResumesAfterCommit(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	legacy := openTestStore(t, dir)
	epoch := seedFileWork(t, legacy)
	writeQuota(t, legacy, func(tx *sql.Tx) error {
		_, err := tx.Exec("UPDATE users SET role='admin' WHERE id=?", journalOwner)
		return err
	}, nil)
	accepted := acceptFile(t, legacy, fileFixture("private-upgrade-job", "GET", epoch), nil)
	if err := legacy.Close(); err != nil {
		t.Fatal(err)
	}
	interrupted := errors.New("simulated interruption")
	options := Options{Directory: dir, PrivateInstallation: true, fault: func(stage string) error {
		if stage == "after-private-upgrade-commit" {
			return interrupted
		}
		return nil
	}}
	if _, err := Open(ctx, options); !errors.Is(err, interrupted) {
		t.Fatalf("expected interruption: %v", err)
	}
	options.fault = nil
	upgraded, err := Open(ctx, options)
	if err != nil {
		t.Fatal(err)
	}
	defer upgraded.Close()
	if upgraded.OwnerID() != journalOwner {
		t.Fatal("upgrade changed the established owner")
	}
	if err := upgraded.Read(ctx, func(tx *sql.Tx) error {
		job, err := ReadFileJob(tx, accepted.ID)
		if err != nil {
			return err
		}
		if job.OwnerUserID != accepted.OwnerUserID || job.SessionID != accepted.SessionID {
			t.Fatal("upgrade changed the historical request")
		}
		return AssertFileRequest(ctx, tx, job.OwnerUserID, job.SessionID, journalNow)
	}); err == nil {
		t.Fatal("historical login authorized a new request")
	}
}

func TestPrivateUpgradeChecksLogArchiveSourceOwner(t *testing.T) {
	const now = "2026-10-21T00:00:01Z"
	for _, tc := range []struct {
		name        string
		sourceOwner string
	}{
		{"same owner", testOwnerID},
		{"missing source", ""},
		{"different owner", "user-000000000000002"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			dir := t.TempDir()
			legacy := openTestStore(t, dir)
			populateLogTestWork(t, legacy)
			source := registerTestSource(t, legacy, testSourceID, testWorkID, testOwnerID)
			archive := LogArchive{Version: logRecordVersion, SourceID: source.SourceID, State: "archived", PublishedAt: now}
			if err := legacy.RecordLogArchive(ctx, source.SourceID, archive, archive.State, now); err != nil {
				t.Fatal(err)
			}
			sourceKey, _ := LogSourceKey(source.SourceID)
			if tc.sourceOwner == "" {
				if err := legacy.Write(ctx, func(tx *sql.Tx) error {
					return DeleteLogRecordTx(tx, sourceKey)
				}); err != nil {
					t.Fatal(err)
				}
			} else if tc.sourceOwner != testOwnerID {
				source.OwnerUserID = tc.sourceOwner
				if err := legacy.PutLogRecord(ctx, sourceKey, source); err != nil {
					t.Fatal(err)
				}
			}
			if err := legacy.Close(); err != nil {
				t.Fatal(err)
			}

			upgraded, err := Open(ctx, Options{Directory: dir, PrivateInstallation: true})
			if upgraded != nil {
				defer upgraded.Close()
			}
			if tc.sourceOwner != testOwnerID {
				if !errors.Is(err, ErrPrivateOwner) {
					t.Fatalf("expected archive ownership rejection: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if upgraded.OwnerID() != testOwnerID {
				t.Fatal("upgrade changed the archive owner")
			}
			archiveKey, _ := LogArchiveKey(source.SourceID)
			stored, found, err := GetLogRecord[LogArchive](ctx, upgraded, archiveKey)
			if err != nil || !found || stored != archive {
				t.Fatalf("upgrade changed archive metadata: %+v, found=%t, err=%v", stored, found, err)
			}
		})
	}
}

func TestPrivateUpgradeRejectsWorkBelongingToDisabledAccount(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	legacy := openTestStore(t, dir)
	seedMutationWork(t, legacy)
	if err := legacy.Write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.Exec("UPDATE users SET enabled=0 WHERE id=?", journalOwner); err != nil {
			return err
		}
		return InsertUser(tx, UserRecord{ID: "user-enabled-admin", Account: "admin", PasswordDigest: "retired", Role: "admin", Enabled: true, CreatedAt: journalNow, UpdatedAt: journalNow})
	}); err != nil {
		t.Fatal(err)
	}
	if err := legacy.Close(); err != nil {
		t.Fatal(err)
	}
	before := make(map[string][]byte)
	for _, name := range []string{MarkerName, DatabaseName, DatabaseName + "-wal", DatabaseName + "-shm"} {
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil && !os.IsNotExist(err) {
			t.Fatal(err)
		}
		before[name] = data
	}
	if _, err := Open(ctx, Options{Directory: dir, PrivateInstallation: true}); !errors.Is(err, ErrPrivateOwner) {
		t.Fatalf("expected ownership rejection: %v", err)
	}
	for name, expected := range before {
		got, err := os.ReadFile(filepath.Join(dir, name))
		if expected == nil && !os.IsNotExist(err) || expected != nil && (err != nil || string(got) != string(expected)) {
			t.Fatalf("rejected upgrade changed %s", name)
		}
	}
}
