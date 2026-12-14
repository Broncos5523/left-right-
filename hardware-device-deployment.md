# Roku companion deployment — staging only

Do not replace the existing Harmony bridge. Run the companion as a separate process on the trusted LAN host.

## Preconditions
- Node.js 22 or newer and a working npm installation on Termux.
- Review the actual deployed Firebase rules against hardware-device-rules.fragment.json. Parent grants must not bypass restrictions.
- Provision a dedicated, least-privilege bridge identity. Do not copy a project-wide Admin credential onto the streaming device without reviewing its permissions. The current startup module uses Admin credentials and is not approved for production until this review is complete.
- Confirm owner UID and database URL locally. Never commit credentials.

## Staging
In a separate directory, obtain the main branch and install firebase-admin locally. Run:
```sh
node --test tests/hardware-device-protocol.test.mjs
```
Check the dependency works on Termux before configuring credentials.

## Acceptance
After security approval, start hardware-device-bridge-start.mjs with locally configured environment variables. Verify heartbeat, then one Home key and app discovery on each selected Roku. Verify app foreground separately. Check existing Harmony controls still work.

## Rollback
Stop only the companion process. Do not stop the Harmony server. Remove companion credentials and revert only the reviewed hardwareDevices rules changes if necessary.

No port forwarding. No automatic launch at boot until physical acceptance.
