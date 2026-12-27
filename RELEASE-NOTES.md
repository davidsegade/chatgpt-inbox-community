# 0.7.0 — copia de lectura en GitHub

- Nueva opción Copia de lectura en GitHub, desactivada por defecto: envía una carpeta elegida a otra rama del mismo repositorio privado para que una IA pueda leer las notas actuales. Nada de esa rama se escribe en la bóveda.
- No envía nada si el repositorio no es privado o si falta la lista de exclusiones `.copiaignore`. Omite las notas que parecen contener una clave.
- Un dispositivo que no ha terminado de sincronizar no reemplaza notas más recientes, y retirar más de la mitad de la copia exige pulsar Copiar.
- La cola de GitHub ya no se descarga entera en cada comprobación.
- La copia necesita un token con Contents: Read and write. Quien no la active puede seguir con el token de solo lectura. Relay y Lite no cambian.
- Comprobado en un iPhone: creación de una nota y envío a la copia. El resto de la aceptación móvil sigue pendiente.

# 0.6.0 — lectura autorizada en relay

- Incorpora leer_nota y consultar_lectura por el relay autenticado, con respuesta caducable y restricción a carpetas autorizadas.
- Añade permiso independiente Permitir lectura de notas, desactivado por defecto y solo visible en modo relay.
- Protege lecturas revocadas, caducadas, fuera de ámbito y duplicadas; preserva creación, edición y adjuntos anteriores.
- El contenido de notas NO se envía a GitHub mediante esta función. El relay recibe temporalmente el texto autorizado.
- Para usar lectura hace falta desplegar por separado el relay actualizado, emparejarlo y activar permiso en Obsidian; instalar solo este plugin no cambia el relay ni habilita lectura.
- La aceptación funcional con un iPhone real se realiza después de la instalación, antes de habilitar el uso habitual.

# 0.5.0 — unified receiver candidate

- Consolidate version-checked editing, recoverable trash/restore and verified binary attachments in Advanced GitHub mode. Relay/Lite stay create-only.
- Keep expanded permissions opt-in, enforce scope/lifecycle guards around asynchronous work, persist idempotent local receipts and retain previous note versions.
- Remember the GitHub secret selection per device, check automatically after selection and recover if secret storage becomes available after initial layout.
- Use portable SHA-256 for binary integrity on mobile WebViews without crypto.subtle.
- Preserve create-only delivery, Relay OAuth/receipt handling and the public plugin identity. A migration preserves private history/ledger and secret identifiers; the private receiver is disabled, not deleted.

Automated validation and the iPhone acceptance results are tracked separately. This source change does not publish a release or deploy a relay.

# 0.4.4 — reception reliability candidate

- Separate verified local notes awaiting a relay receipt from confirmed delivery, conflicts and blocked requests.
- Cancel outstanding receiver waits on background/offline/unload, fence stale mode results, bound network requests to 20 seconds and retry transient failures with capped backoff.
- Respect the normal interval on repeated focus events and resume reception after interrupted checks.
- Check the authorized default destination and available client authorization during setup; prevent concurrent pairing button actions.
- Add an explicit synthetic note test with persistent idempotency key, normal scope/capacity/retention limits, real receipt lookup and local content/identity verification. Requires the separate relay to be updated to 0.4.4; older relays retain ordinary reception.
- Add a local diagnostic report containing only versions, states, timestamps and counts, with review/selection and no automatic upload.
- Correct the published 0.4.3 documentation state and record mobile acceptance limits.

147 automated tests, full Obsidian lint/typecheck/build and a native Obsidian 1.14.5 relay/client/receipt acceptance passed locally. PostgreSQL CI is required before release. Physical iPhone acceptance remains pending. This source tree is a candidate; no 0.4.4 publication or production relay deployment is implied.

# 0.4.3 — review correction candidate

- Validate JSON envelopes, relay replies, GitHub listings/blobs and saved settings/history from unknown inputs before use. Preserve valid settings, secrets by identifier, receipts and create-only delivery.
- Searchable declarative settings and public update API; no deprecated display override.
- History search traverses only authorized subtrees and rechecks scope before content reads. Folder selection still needs local metadata enumeration.
- Remove clipboard APIs; select generated instructions for native copy on macOS/iOS.
- Run the full Obsidian recommended lint preset and unsafe TypeScript checks in CI. TypeScript 6.0 is used because the current TypeScript ESLint parser supports versions below 6.1.
- Pin the development dependency override for patched moment; runtime plugin bundle remains browser-only.
- 122 automated tests, typecheck, build and lint passed locally. Desktop settings layout, settings search and native text selection were verified on Obsidian 1.14.5 in a disposable vault. Physical iPhone acceptance of this candidate is pending. PostgreSQL verification is also run by CI.
- Add a draft-release workflow with build provenance attestations; attestations only exist after that workflow succeeds.

The official 0.4.2 scorecard showed 81 warnings and 6 other observations. Base64 decoding is required for GitHub blobs. Vault enumeration remains necessary for the explicit folder picker. Unavailable malware/obfuscation scans are scanner limitations, not results this repository can certify.

# ChatGPT Inbox Community 0.4.1

Create Markdown notes through a paired OAuth/PKCE MCP relay, Lite links or an advanced GitHub inbox. Obsidian must be active to receive. No public hosted relay is included.

## Changes

- Fix browser OAuth consent: keep same-origin Origin on form submissions, allow the validated callback origin through form CSP, and encode CSP delimiters in unusual URL hostnames.
- Add rotating refresh credentials, bound to the original client, resource and authorized scope. Reuse revokes the affected grant. Expiry is seven inactive days or thirty days from consent; an additional safety limit bounds rotation history.
- Preserve registered DCR client IDs across reconnects. Snapshots made by older relays still load; existing access tokens continue until expiry, but users must authorize again to receive refresh credentials.
- Retry initial PostgreSQL lease contention for up to two minutes. Pending/failed storage returns HTTP 503. Connection loss after loading remains terminal to prevent stale-snapshot writes.
- Drain active requests and release storage on SIGTERM/SIGINT. The relay remains single-writer; deployments may briefly return 503 during handover and do not promise zero downtime.
- Raise the declared minimum to Obsidian 1.14.5, the desktop version with native acceptance evidence. This does not certify every physical mobile scenario.
- Update setup, privacy, operator instructions and acceptance evidence.

## Existing behavior

Notes are create-only; folder permissions are checked on receipt, conflicts preserve existing files, retry keys avoid duplicates, and only `delivered` confirms a verified local write. The mobile bundle has no Node.js/Electron dependencies. Device secrets are not copied through `data.json`.

## Upgrade

Update the relay as well as the Obsidian plugin. Reauthorize the MCP client once to obtain refresh credentials. Use a distinct secret and pairing on each receiving device. A compatible client handles subsequent refreshes; exact client behavior and account permissions still apply.

The published plugin is independent of any existing private installation and uses the ID `chatgpt-inbox-community`. A general public relay service, hosted database policy and production service guarantee are not part of this release.
