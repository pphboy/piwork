# Single-host deployment

**English** | [简体中文](README.zh-CN.md)

Requires Linux x86-64, rootful Docker Engine 28+ and Compose 2.24+. The default starts only the unified application container; initialize in the browser without business environment variables. Use the Linux native CLI as the client.

Uses its own `/var/lib/piwork/examples/single-host/core` directory. Stop conflicting installations first, preserving their data.

This image provides the private Desktop entry without a Piwork sign-in.

```sh
docker compose -f docker-compose.yml up --detach --wait --wait-timeout 600 core
```

Open `http://127.0.0.1:17891`. Configured installations open Works directly. On first use, configure or select a model in Desktop and choose **Save and continue**. Core binds the runtime and prepares dependencies. Model Test is optional and saving does not call the model. On Works, open **··· → Settings**. It opens on **Runtime**. Use **Model library**, **Library**, and **New Work defaults** to manage the other settings.

UI defaults to `127.0.0.1:17891` and Core to `127.0.0.1:17871` for a single-owner host or private VM. Remote access requires operator-authorized forwarding. Loopback alone cannot distinguish users of a shared host. Browsers only connect to UI for files, events, and `/services/<workId>/<serviceId>/<port>/`. The backend connects to Core over loopback. Host, Origin and CSRF are validated at the browser entry. The internal Agent uses mTLS on 7172, and user Services publish no host ports.

Hosted Services share the workbench origin and must be trusted: scripts can use the current user’s UI permissions. Apps must support a dynamic Service URL prefix; old root-path apps, images and packages are not rewritten automatically. Services support server-side login using response Cookies, Basic/Bearer, HTTP, SSE and WebSocket. Response Cookies stay on the server, partitioned by browser session and Service; Secure Cookies are not forwarded through the HTTP entry. Apps that read/write document.cookie or Cookie Store (including script-read CSRF Cookies) are not guaranteed to work transparently. Script-written browser Cookies are not isolated across Services on the same IP and are never forwarded upstream. Hard-coded .work URLs, cross-site SSO and upstream HTTPS are outside transparent support. Application CSP/X-Frame-Options remain intact; open an application tab when embedding is denied.

An optional Linux native client connects to the existing Core. Exiting the client leaves Core and Works running:

```sh
piwork-cli --core http://127.0.0.1:17871 desktop --port 17901
```

```sh
docker compose -f docker-compose.yml stop core
docker compose -f docker-compose.yml up --detach --wait --wait-timeout 600 core
```

Core builds with startup preparation reuse can reuse successful checks kept in the data volume for the same Engine, images and rules; first record creation and invalidation still require full verification. While defaults are preparing, global /readyz remains unready, but an existing Work can recover and be accessed after its own current checks succeed. Restart performance targets do not apply to first installation, new images or first record creation.

Core process logs are stored under `logs/core/` in the Core data directory with 16 MiB shards, 256 MiB and 7-day retention. Keep the data volume mounted; see the [installation guide](../../deploy/docker/README.md#terminal-operations) for coverage boundaries.

Administrators can export Core safe platform logs plus all of their own Work logs from the Linux CLI or the Desktop account menu (**Export logs**). Export never stops or applies a Work. CLI: `piwork-cli --core http://SERVER_IP:17871 login --account admin`, then `piwork-cli --core http://SERVER_IP:17871 logs export --output ./piwork-logs.zip`; recover the original task with `logs show EXPORT_ID` and `logs download EXPORT_ID --output FILE`. Ready archives are kept for 24 hours; partial results keep complete=false and list gaps in manifest.json. Closing the UI panel or interrupting the CLI does not cancel an accepted Core task. The GUI flow requires no commands; download the ZIP and send it manually to a trusted maintainer. This feature does not upload it automatically.

Normal shutdown preserves users, models, Work IDs, history and volumes. Do not use down -v or global prune. See the [installation guide](../../deploy/docker/README.md#terminal-operations).
