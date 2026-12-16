# Consolidated release gate — Dec 16, 2026

Candidate gateway source commit 61c5699a6a3ecacdaaec867672d6c92cfdf7f228; Git blob 04f8854c10c359a4dbd78ed8e63df12044e30805. Automated workflow 49726032313 completed successfully (syntax check and 31 test cases, including wrapper syntax and controller settings binding). Preserve renderer pin 02dbb337e873b1123e5b17ab207da6d27dae09d7. Installed gateway remains the previous approved basketball stability build.

## Release blocker
Direct inspection of the pinned and current main branding manifests: NFL 32 teams, NHL 32 teams, CFB 185 teams; zero production-approved distinct secondary logos. NFL 32 rally cries, NHL 1, CFB 1. Two alternate logo references are image-inspected review-only. The approved takeover renderer deliberately withholds top-right effects when required alternate logos/rally cries are unavailable. Do not silently bypass this guard or treat review-only assets as approved.

## Remaining physical acceptance
- Verify top-right local live routes on Silk, all scene changes, connection recovery, and FX shared release timing. Automated tests are fixtures, not real upstream or TV acceptance.
- Top-left stadium remains on existing receiver, not moved to LAN by this candidate.
- GTA wing gallery, HDMI 1/3 selection, console launch and other hardware actions remain physical review items.
- Do not overwrite working gateway before a consolidated install/rollback decision. No controller writes or hardware actions performed.
