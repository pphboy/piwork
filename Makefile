SHELL := /bin/bash
export GOTOOLCHAIN := local
export CGO_ENABLED := 0
TEST_JOBS ?= auto

.PHONY: help generate build build-go native-agent-images native-helper-images native-compatibility-images workstation-fixture test test-go test-integration test-integration-go test-native-host harness-fixtures webui-assets console-webui-assets acceptance acceptance-index release

help:
	@echo 'generate             Generate fixed Go/TS protocols and native HTTP DTOs'
	@echo 'check-maintenance    Check native/UI boundaries, docs and UI language'
	@echo 'check-generated      Re-run protocol generators and reject stale outputs'
	@echo 'check-generated-ui   Rebuild every embedded WebUI and reject stale outputs'
	@echo 'check-ui-assets      Rebuild both embedded WebUI trees for drift checking'
	@echo 'check-style          Check touched Go/TS/JS/CSS formatting only'
	@echo 'build                Build retained Pi harness, browser UI and Go programs'
	@echo 'test                 Run retained Pi harness and Go unit tests'
	@echo 'test-integration     Run Go Engine and real Go browser integration tests'
	@echo 'acceptance           Run integration tests and require every scenario to have evidence'
	@echo 'release              Build native images and a checksumed release archive'
	@echo 'build-go             Build piwork-core and piwork-cli for Linux'
	@echo 'build-cli            Build the standalone Linux client and Desktop assets'
	@echo 'native-agent-images  Build Agent targets containing Go MCP/package helpers'
	@echo 'native-helper-images Build Go file/snapshot helper images'
	@echo 'native-compatibility-images Build real SDK-version and registry fault fixtures'
	@echo 'test-go              Run Go unit and wire contract tests'
	@echo 'test-integration-go  Run full five-package inventory once (TEST_JOBS=auto|N)'
	@echo 'acceptance-index     Reconcile pending scenario evidence with the matrix'
	@echo 'test-native-host     Run released programs in scratch against an independent Engine'

generate:
	node scripts/generate-work-history.mjs
	node scripts/generate-protocol.mjs
	npm run build -w @piwork/contracts
	node scripts/generate-http-contracts.mjs

.PHONY: check-release-info
check-release-info:
	go run ./scripts/releaseinfo-check --version "$(or $(PIWORK_BUILD_VERSION),$(shell node -p "require('./package.json').version"))" --require-current

build-go:
	bash scripts/build-go.sh

.PHONY: build-cli
build-cli:
	node scripts/build-cli.mjs

webui-assets:
	npm run clean -w @piwork/desktop-webui
	npm run build -w @piwork/desktop-webui

# The production build embeds only Desktop. Console is rebuilt with its own
# clean step for the UI drift check, so `make build` and `make test` keep their
# current scope while both embedded trees are still compared against sources.
console-webui-assets:
	npm run clean -w @piwork/console-webui
	npm run build -w @piwork/console-webui

.PHONY: legacy-webui-fixtures
legacy-webui-fixtures:
	npm run build -w @piwork/console-webui

build: harness-fixtures webui-assets
	$(MAKE) build-go

native-agent-images:
	bash scripts/build-native-agent-images.sh

native-helper-images:
	docker build -f Dockerfile.file-helper.native --build-arg PIWORK_COMMIT="$$(git rev-parse HEAD)" --build-arg PIWORK_DIRTY="$$(test -z "$$(git status --porcelain)" && echo false || echo true)" -t piwork-file-helper:go-migration-acceptance .
	docker build -f Dockerfile.snapshot-helper.native --build-arg PIWORK_COMMIT="$$(git rev-parse HEAD)" --build-arg PIWORK_DIRTY="$$(test -z "$$(git status --porcelain)" && echo false || echo true)" -t piwork-snapshot-helper:go-migration-acceptance .

native-compatibility-images: native-agent-images
	docker build -f internal/coreapp/testdata/Dockerfile.sdk-compatibility --target old-sdk -t piwork-agentd:go-migration-sdk-0860 .
	docker build -f internal/coreapp/testdata/Dockerfile.sdk-compatibility --target unavailable-registry -t piwork-agentd:go-migration-registry-unavailable .

test-go:
	# Generated bundles and local verification files in dist are not source packages.
	go test -mod=readonly ./cmd/... ./internal/... ./scripts/...

test: build test-go check-maintenance legacy-webui-fixtures
	node --test scripts/*.test.mjs
	node --test apps/ui-shared/*.test.mjs
	npm run test:unit -w @piwork/console-webui
	npm run test:unit -w @piwork/contracts -w @piwork/pi-package -w @piwork/work-store -w @piwork/pi-adapter -w @piwork/agentd
	npm run typecheck -w @piwork/desktop-webui -w @piwork/console-webui
	node apps/desktop-webui/test/private-entry.mjs

harness-fixtures:
	npm run clean -w @piwork/contracts -w @piwork/pi-package -w @piwork/work-store -w @piwork/pi-adapter -w @piwork/agentd
	npm run build -w @piwork/contracts -w @piwork/pi-package -w @piwork/work-store -w @piwork/pi-adapter -w @piwork/agentd

workstation-fixture:
	node scripts/build-workstation-fixture.mjs

.PHONY: web-base-image
web-base-image:
	node scripts/build-web-base.mjs

.PHONY: fastapi-htmx-base-image
fastapi-htmx-base-image:
	node scripts/build-fastapi-htmx-base.mjs

.PHONY: fastapi-htmx-workstation-fixture
fastapi-htmx-workstation-fixture: fastapi-htmx-base-image
	node --input-type=module -e 'import {readFileSync} from "node:fs"; import {execFileSync} from "node:child_process"; const c=JSON.parse(readFileSync("dist/fastapi-htmx-base/candidate.json")); execFileSync("docker",["tag",c.imageId,"piwork-fastapi-workstation:acceptance"]);'

.PHONY: native-history4-web-base-fixture
native-history4-web-base-fixture:
	docker build -f internal/coreapp/testdata/Dockerfile.memory-history4-web-base -t piwork-memory-history4-web-base:acceptance .

test-integration-go:
	node scripts/run-core-integration.mjs --jobs "$(TEST_JOBS)"

test-integration: test-integration-go legacy-webui-fixtures
	npm run test:browser -w @piwork/desktop-webui
	npm run test:real-core -w @piwork/desktop-webui
	npm run test:browser -w @piwork/console-webui
	npm run test:real-core -w @piwork/console-webui

acceptance-index:
	node scripts/update-go-acceptance-index.mjs

test-native-host: release workstation-fixture
	PIWORK_TEST_RELEASE_BIN="dist/release/piwork-linux-amd64-$$(git rev-parse --short=12 HEAD)/bin" node scripts/native-host-acceptance.mjs

acceptance: test-integration test-native-host acceptance-index
	node scripts/check-native-boundary.mjs
	node scripts/check-native-image-boundary.mjs
	node scripts/check-go-acceptance.mjs

release:
	node scripts/release-linux.mjs

# Select these by the affected owner; a documentation-only change does not
# require real Docker/model integration or rebuilding protocol generators.
.PHONY: check-maintenance check-generated check-generated-ui check-ui-assets check-style
check-maintenance:
	node scripts/check-native-boundary.mjs
	node scripts/check-webui-boundaries.mjs
	node scripts/check-repository-docs.mjs
	node scripts/check-docker-quickstart.mjs
	node scripts/check-ui-language.mjs

check-generated:
	node scripts/check-generated.mjs http

check-generated-ui:
	node scripts/check-generated.mjs ui

# Same recipe used by check-generated-ui when the full UI drift comparison runs.
check-ui-assets: webui-assets console-webui-assets

check-style:
	node scripts/check-source-style.mjs
