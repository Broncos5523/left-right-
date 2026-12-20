#!/usr/bin/env python3
"""Audit coverage claims without equating rows, box scores and official completeness.

Reads the small existing catalog/manifest files only. It does not download shards,
merge source identities, infer zeroes, or add supplemental games to primary totals.
"""
import argparse
import datetime
import gzip
import hashlib
import json
from pathlib import Path
import subprocess

LEAGUES = ("NFL", "NBA", "NHL", "MLB", "WNBA", "NCAAF", "NCAAB")
KINDS = ("result", "player_box", "team_box", "lineup", "play_by_play")
CONFIDENCE = ("verified", "mathematically_reconstructed", "ai_estimated", "unavailable",
              "conflicting", "not_applicable", "not_historically_tracked", "pending_verification")


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def count(value):
    """Booleans, negatives and fractional counts are invalid, not zero."""
    if value is None:
        return None
    if type(value) is not int or value < 0:
        raise ValueError(f"invalid coverage count: {value!r}")
    return value


def aggregate(rows, key):
    values = [count(row.get(key)) for row in rows]
    known = [v for v in values if v is not None]
    return {"reportedKnownSum": sum(known) if known else None,
            "allListedSeasonsReported": bool(values) and len(known) == len(values),
            "unknownListedSeasons": len(values) - len(known)}


def dataset_audit(dataset_id, gamebook, *, supplemental=False):
    rows = gamebook.get("coverage", [])
    seen = set()
    for row in rows:
        year = row["year"]
        if year in seen:
            raise ValueError(f"{dataset_id}: duplicate season {year}")
        seen.add(year)
        games = count(row.get("games"))
        for key in ("gamesWithPlayerData", "gamesWithTeamStats", "scoreReconciled"):
            value = count(row.get(key))
            if value is not None and games is not None and value > games:
                raise ValueError(f"{dataset_id}/{year}: {key} exceeds listed games")
    total = count(gamebook.get("games"))
    player = aggregate(rows, "gamesWithPlayerData")
    team = aggregate(rows, "gamesWithTeamStats")
    # A subset of years (NFL) must not look like a fully enumerated archive.
    listed = aggregate(rows, "games")
    all_results_listed = listed["allListedSeasonsReported"] and listed["reportedKnownSum"] == total
    for result in (player, team):
        result["allArchiveSeasonsEnumerated"] = all_results_listed
        result["reportedArchiveTotal"] = (result["reportedKnownSum"] if
            result["allListedSeasonsReported"] and all_results_listed else None)
    return {
        "datasetId": dataset_id,
        "manifest": gamebook.get("manifest"),
        "evidenceLevel": "catalog_manifest_claim; source rows not recounted by this audit",
        "reportedStatus": gamebook.get("status"),
        "reportedGameRecords": total,
        "knownHistoricalUniverse": None,
        "historicalCompleteness": None,
        "phaseAccounting": "source-defined; final status and official eligibility require game-level validation",
        "firstYear": gamebook.get("firstYear"), "lastYear": gamebook.get("lastYear"),
        "seasonConvention": gamebook.get("seasonConvention"),
        "isSupplemental": supplemental,
        "addedToPrimaryGameTotal": False,
        "crossDatasetIdentityReconciliation": "not_certified_by_this_audit",
        "coverage": {
            "result": {"reportedGameRecords": total, "verifiedFinalGames": None},
            "player_box": {"rowPresence": player, "completeBoxScores": None, "partialBoxScores": None},
            "team_box": {"rowPresence": team, "completeBoxScores": None, "partialBoxScores": None},
            "lineup": {"games": None}, "play_by_play": {"games": None}},
        "knownAbsenceWithinListedSeasons": {
            "playerRows": sum(r["games"]-r["gamesWithPlayerData"] for r in rows
                              if r.get("games") is not None and r.get("gamesWithPlayerData") is not None)
                          if any(r.get("games") is not None and r.get("gamesWithPlayerData") is not None for r in rows) else None,
            "teamRows": sum(r["games"]-r["gamesWithTeamStats"] for r in rows
                            if r.get("games") is not None and r.get("gamesWithTeamStats") is not None)
                        if any(r.get("games") is not None and r.get("gamesWithTeamStats") is not None for r in rows) else None,
            "scope": "Only explicitly enumerated season rows; not all missing historical boxes."},
        "declaredSourceGaps": gamebook.get("missing", []),
        "confidenceObservationCounts": dict.fromkeys(CONFIDENCE),
        "conflictingRecords": None,
        "unresolvedIdentities": None,
        "seasons": [{"year": r["year"], "reportedGameRecords": r.get("games"),
                     "gamesWithPlayerRows": r.get("gamesWithPlayerData"),
                     "gamesWithTeamRows": r.get("gamesWithTeamStats"),
                     "completePlayerBoxScores": None, "completeTeamBoxScores": None,
                     "gamesWithLineups": None, "gamesWithPlayByPlay": None,
                     "knownHistoricalUniverse": None, "historicalCompleteness": None}
                    for r in rows],
        "limitations": gamebook.get("limitations"),
        "source": gamebook.get("source"), "license": gamebook.get("license"),
        "attribution": gamebook.get("attribution")}


def snapshot_evidence(root, manifest_paths):
    evidence = []
    for relative in sorted(set(p for p in manifest_paths if p is not None)):
        path = root / relative
        available = path.is_file()
        entry = {"path": relative, "availableLocally": available,
                 "sha256": hashlib.sha256(path.read_bytes()).hexdigest() if available else None}
        if available:
            # Check the manifest itself; this does not certify referenced shard contents.
            value = read(path)
            entry["validJson"] = isinstance(value, (dict, list))
        evidence.append(entry)
    return evidence


def repository_state(root):
    def run(*args):
        result = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
        return result.stdout.strip() if result.returncode == 0 else None
    return {"commit": run("rev-parse", "HEAD"), "branch": run("branch", "--show-current"),
            "productionIntegration": "not_verified_by_manifest_or_artifact_generation",
            "deploymentGate": "review_and_source_level_integration_validation_required"}


def attach_manifest_evidence(dataset, root):
    """Retain source-manifest counters without promoting them to completeness."""
    relative = dataset.get("manifest")
    path = root / relative if relative else None
    if path is None or not path.is_file():
        dataset["catalogComparedWithLocalManifest"] = False
        return
    source = read(path)
    coverage = source.get("coverage", [])
    if isinstance(coverage, dict):
        rows = [{"year": int(year), **values} for year, values in coverage.items()]
    else:
        rows = coverage
    manifest_total = source.get("games")
    if manifest_total is None and rows:
        counted = aggregate(rows, "games")
        manifest_total = counted["reportedKnownSum"] if counted["allListedSeasonsReported"] else None
    if manifest_total is not None and count(manifest_total) != dataset["reportedGameRecords"]:
        raise ValueError(f"catalog/manifest game-count disagreement for {relative}")
    dataset["catalogComparedWithLocalManifest"] = True
    source_years = {r["year"]: r for r in rows}
    for row in dataset["seasons"]:
        found = source_years.get(row["year"])
        if found is not None and found.get("games") is not None and found["games"] != row["reportedGameRecords"]:
            raise ValueError(f"catalog/manifest season-count disagreement for {relative}/{row['year']}")
    counters = {}
    for key in ("sourceBoxScoreGames", "sourcePlayByPlayGames", "gamesWithBothTeamRows",
                "gamesWithBattingAndPitching", "linkedStatRows", "unmatchedStatRows"):
        if type(source.get(key)) is int:
            counters[key] = count(source[key])
        elif any(key in r for r in rows):
            counters[key] = aggregate(rows, key)
    source_rows = {}
    for key in ("playerRows", "skaterRows", "goalieRows", "teamRows", "battingRows", "pitchingRows", "fieldingRows", "teamstatsRows"):
        if type(source.get(key)) is int:
            source_rows[key] = count(source[key])
        elif any(key in r for r in rows):
            source_rows[key] = aggregate(rows, key)
    dataset["sourceManifestCounters"] = counters
    dataset["sourceRowCounters"] = source_rows
    # Preserve Retrosheet's alternative stat types and competition scopes.
    # They are evidence dimensions, never interchangeable observations to sum.
    for source_key, output_key in (("rows", "sourceCategoryRows"), ("statTypes", "sourceStatTypes"),
                                   ("gameTypes", "sourceCompetitionTypes")):
        if isinstance(source.get(source_key), dict):
            dataset[output_key] = {key: count(value) for key, value in source[source_key].items()}
        elif any(isinstance(row.get(source_key), dict) for row in rows):
            keys = sorted({key for row in rows for key in (row.get(source_key) or {})})
            dataset[output_key] = {key: aggregate([{key: row.get(source_key, {}).get(key)} for row in rows], key)
                                  for key in keys}
    dataset["sourceFlagsPolicy"] = "Source flags describe upstream evidence, not audited completeness or locally acquired play-by-play. Source rows may include metadata, bounds, alternate stat types and repeated stints."
    # The catalog currently drops this explicitly reported MLB team-row counter.
    if "gamesWithBothTeamRows" in counters:
        known = counters["gamesWithBothTeamRows"]
        total = known if type(known) is int else known.get("reportedKnownSum")
        dataset["coverage"]["team_box"]["sourceReportedGamesWithBothTeamRows"] = total
    conflicts = {}
    for key in ("conflictingPlayerRows", "conflictingCategories", "duplicateKeysExcluded"):
        if any(key in r for r in rows):
            conflicts[key] = aggregate(rows, key)
    dataset["sourceConflictAndDuplicateCounters"] = conflicts


def staged_manifest_audit(path=None, *, source=None, manifest_sha256=None, locator=None):
    """Report actual staged manifests; no staged record enters official totals."""
    if source is None:
        source = read(path)
        manifest_sha256 = hashlib.sha256(path.read_bytes()).hexdigest()
        locator = f"{path.parent.name}/{path.name}"
    result = {"manifest": locator,
              "manifestSha256": manifest_sha256,
              "source": source.get("source", source.get("sourceUrl")),
              "attribution": source.get("attribution"), "sourceTerms": source.get("sourceTerms", source.get("termsUrl")),
              "stage": "acquired_and_normalized_source_manifest; not_database_or_production_integration",
              "addedToPrimaryGameTotal": False, "productionIntegration": "not_verified",
              "limitations": source.get("limitations")}
    coverage = source.get("coverage", [])
    if source.get("league") == "NA":
        games = aggregate(coverage, "games")
        if not games["allListedSeasonsReported"]:
            raise ValueError("staged NA manifest has incomplete game counters")
        player_counts = [count(row.get("rows", {}).get(category)) for row in coverage
                         for category in ("batting", "pitching", "fielding")]
        result.update({"id": "national-association-1871-1872-1874", "kind": "historical_gamebook",
            "games": games["reportedKnownSum"], "years": [r["year"] for r in coverage],
            "playerSourceRecords": sum(player_counts) if all(v is not None for v in player_counts) else None,
            "scoreConflictRecords": sum(len(row["scoreConflicts"]) for row in coverage)
                                    if all(isinstance(row.get("scoreConflicts"), list) for row in coverage) else None,
            "sourceReleaseHashes": {str(row["year"]): row.get("sourceSha256") for row in coverage}})
        documentary = {}
        keys = sorted({key for row in coverage for key in row.get("documentaryRows", {})})
        for key in keys:
            documentary[key] = aggregate([row.get("documentaryRows", {}) for row in coverage], key)
        result["documentarySourceCounters"] = documentary
        complete = documentary.get("gamesWithCompleteStartingLineups", {}).get("reportedKnownSum")
        if complete is not None and complete > result["games"]:
            raise ValueError("staged NA complete-lineup count exceeds games")
        result["gamesWithCompleteStartingLineups"] = complete
        result["gamesWithoutCompleteStartingLineups"] = result["games"]-complete if complete is not None else None
        result["completePlayerBoxScores"] = None
        result["completeTeamBoxScores"] = None
        result["gamesWithAcquiredPlayByPlay"] = None
        result["statObservationPolicy"] = "metricNonNullRows includes record-order/position metadata; not counted as independently verified statistical observations"
    elif source.get("collection") == "Retrosheet historical transactions":
        result.update({"id": "retrosheet-historical-transactions", "kind": "transactions",
            "sourceRows": count(source.get("sourceRows")),
            "distinctTransactionGroups": count(source.get("distinctTransactionGroups")),
            "sourcePlayerIds": count(source.get("sourcePlayerIds")),
            "duplicateExactSourceRows": count(source.get("duplicateExactSourceRows")),
            "unresolvedNameRows": count(source.get("identityRows", {}).get("unresolved_name")),
            "invalidDateRows": len(source["invalidDateRows"]) if isinstance(source.get("invalidDateRows"), list) else None,
            "years": [min(r["year"] for r in coverage), max(r["year"] for r in coverage)] if coverage else None,
            "sourceReleaseHash": source.get("sourceSha256"),
            "gameCoverageContribution": 0,
            "participationPolicy": "A transaction establishes neither game participation nor official statistical eligibility."})
    else:
        raise ValueError(f"unsupported staged manifest: {path}")
    return result


def documentary_release_audit(root):
    """Inspect persisted release and its two compressed source manifests only."""
    relative = "historical-data/documentary-release/manifest.json"
    path = root / relative
    if not path.is_file():
        return None, []
    release = read(path)
    if release.get("classification") != "source_documentary_layer":
        raise ValueError("unsupported documentary release classification")
    if release.get("primaryResultGamesAdded") != 0:
        raise ValueError("documentary release must not add primary result games")
    if release.get("productionIntegrated") is not False or release.get("officialRecordEligible") is not False:
        raise ValueError("documentary release production and official-record gates must remain disabled")
    staged = []
    compressed_evidence = []
    for key, member_name in (("nationalAssociation", "national-association/manifest.json.gz"),
                             ("transactions", "transactions/manifest.json.gz")):
        section = release.get(key, {})
        source = section.get("sourceManifest")
        if not isinstance(source, dict):
            raise ValueError(f"documentary release missing embedded {key} manifest")
        expected_source_hash = section.get("inputManifestSha256")
        member = release.get("members", {}).get(member_name, {})
        compressed_path = path.parent / member_name
        if not compressed_path.is_file():
            raise ValueError(f"documentary release missing compressed manifest {member_name}")
        compressed = compressed_path.read_bytes()
        compressed_hash = hashlib.sha256(compressed).hexdigest()
        if compressed_hash != member.get("sha256"):
            raise ValueError(f"compressed manifest hash mismatch: {member_name}")
        raw = gzip.decompress(compressed)
        source_hash = hashlib.sha256(raw).hexdigest()
        if source_hash != expected_source_hash or source_hash != member.get("sourceSha256"):
            raise ValueError(f"source manifest hash mismatch: {member_name}")
        if json.loads(raw) != source:
            raise ValueError(f"embedded source manifest differs from compressed manifest: {member_name}")
        entry = staged_manifest_audit(source=source, manifest_sha256=source_hash,
            locator=f"{relative}#{key}.sourceManifest")
        entry.update({"repositoryIntegration": "compressed_source_archives_and_readonly_adapter",
                      "stage": "persisted_documentary_release; production_and_official_statistics_disabled",
                      "productionIntegration": "disabled_in_documentary_release" if release.get("productionIntegrated") is False else "not_verified",
                      "productionIntegrated": release.get("productionIntegrated"),
                      "officialRecordEligible": release.get("officialRecordEligible")})
        staged.append(entry)
        compressed_evidence.append({"path": f"historical-data/documentary-release/{member_name}",
            "compressedSha256": compressed_hash, "sourceManifestSha256": source_hash,
            "compressedBytes": len(compressed), "uncompressedBytes": len(raw),
            "embeddedSourceManifestMatches": True})
    result = {"manifest": relative, "manifestSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
              "classification": release["classification"],
              "repositoryIntegration": "compressed_source_archives_and_readonly_adapter",
              "productionIntegrated": release.get("productionIntegrated"),
              "officialRecordEligible": release.get("officialRecordEligible"),
              "primaryResultGamesAdded": 0, "memberCount": len(release.get("members", {})),
              "reportedCompressedBytes": release.get("compressedBytes"),
              "reportedUncompressedBytes": release.get("uncompressedBytes"),
              "compressedManifestEvidence": compressed_evidence,
              "memberAuditScope": "two source manifests and release hash; other compressed data members not recounted by coverage audit"}
    return result, staged


def observation_build_audit(root):
    relative = "historical-data/observation-import-report.json"
    path = root / relative
    if not path.is_file():
        return None
    report = read(path)
    counts = {key: count(value) for key, value in report.get("counts", {}).items()}
    classifications = {key: count(value) for key, value in report.get("classificationCounts", {}).items()}
    if counts.get("observations") is not None and counts.get("teamObservations") is not None and classifications:
        expected = counts["observations"] + counts["teamObservations"]
        if sum(classifications.values()) != expected:
            raise ValueError("observation build classification counts do not reconcile")
    return {"report": relative, "reportSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "evidenceLevel": "inspected_database_build_report; database not reopened or recounted by coverage audit",
            "league": report.get("league"), "source": report.get("source"),
            "counts": counts, "classificationCounts": classifications,
            "officialCountingEnabled": report.get("officialCountingEnabled"),
            "productionIntegrated": report.get("productionIntegrated"),
            "databaseSha256": report.get("databaseSha256"),
            "compressedSha256": report.get("compressedSha256"),
            "reportedDatabaseIntegrity": report.get("databaseIntegrity"),
            "reportedForeignKeyCheck": report.get("foreignKeyCheck"),
            "limitations": report.get("limitations"),
            "totalScope": "NA source observations only; not seven-league completeness or official-record eligibility"}


def build_audit(catalog, root, previous=None, staged_manifests=()):
    datasets = {}
    leagues = {}
    manifest_paths = ["historical-data/encyclopedia-catalog.json"]
    for league in LEAGUES:
        entry = catalog.get("leagues", {}).get(league)
        if entry is None:
            leagues[league] = {"status": "missing_catalog_entry", "knownHistoricalUniverse": None}
            continue
        key = f"{league.lower()}-gamebook"
        datasets[key] = dataset_audit(key, entry.get("gamebook", {}))
        paths = [entry.get("playerArchive", {}).get("manifest"),
                 entry.get("recordbook", {}).get("manifest"), entry.get("gamebook", {}).get("manifest")]
        manifest_paths.extend(paths)
        metrics = {}
        scopes = []
        for source in entry.get("recordbook", {}).get("sources", []):
            source_index = len(scopes)
            scopes.append({"archive": source.get("archive"), "years": source.get("years"),
                           "coverageNote": source.get("coverageNote")})
            for metric, label in (source.get("metrics") or {}).items():
                metrics.setdefault(metric, {"label": label, "sources": [],
                                          "verifiedObservations": None, "eraCompleteness": None})
                metrics[metric]["sources"].append(source_index)
        leagues[league] = {
            "status": "cataloged_coverage_not_official_completeness", "primaryDataset": key,
            "reportedGameRecords": datasets[key]["reportedGameRecords"],
            "knownHistoricalUniverse": None, "historicalCompleteness": None,
            "reportedPlayerIdentities": entry.get("playerArchive", {}).get("players"),
            "playerIdentityCompleteness": None, "teamIdentityCompleteness": None,
            "unresolvedIdentities": None, "metricRegistryFromExistingRecordbook": metrics,
            "recordbookSourceScopes": scopes,
            "perPlayerMetricCoverage": "not_measured_by_catalog",
            "perTeamMetricCoverage": "not_measured_by_catalog"}
        individual = entry.get("individualGamebook")
        if individual:
            ikey = f"{league.lower()}-individual-gamebook"
            datasets[ikey] = dataset_audit(ikey, individual, supplemental=True)
            manifest_paths.append(individual.get("manifest"))
            leagues[league]["additionalDatasets"] = [ikey]
    for name, book in catalog.get("supplementalGamebooks", {}).items():
        key = f"supplemental-{name}"
        datasets[key] = dataset_audit(key, book, supplemental=True)
        manifest_paths.append(book.get("manifest"))
    for dataset in datasets.values():
        attach_manifest_evidence(dataset, root)
    totals = [d["reportedGameRecords"] for d in datasets.values() if not d["isSupplemental"]]
    primary_sum = sum(totals) if totals and all(v is not None for v in totals) else None
    expected = catalog.get("totalPublishedGameResults")
    if primary_sum != expected:
        raise ValueError(f"catalog total {expected} differs from primary sum {primary_sum}")
    release, persisted = documentary_release_audit(root)
    observation_build = observation_build_audit(root)
    if release:
        manifest_paths.append(release["manifest"])
    if observation_build:
        manifest_paths.append(observation_build["report"])
    evidence = snapshot_evidence(root, manifest_paths)
    catalog_hash = hashlib.sha256(json.dumps(catalog, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    explicit_staged = [staged_manifest_audit(Path(path)) for path in staged_manifests]
    if len({entry["id"] for entry in explicit_staged}) != len(explicit_staged):
        raise ValueError("duplicate staged acquisition id")
    persisted_by_id = {entry["id"]: entry for entry in persisted}
    staged = list(persisted)
    for entry in explicit_staged:
        if entry["id"] in persisted_by_id:
            if entry["manifestSha256"] != persisted_by_id[entry["id"]]["manifestSha256"]:
                raise ValueError("explicit staged manifest conflicts with persisted documentary release")
        else:
            staged.append(entry)
    fingerprint = hashlib.sha256(json.dumps({"catalogContent": catalog_hash, "files": evidence,
                                            "staged": staged}, sort_keys=True).encode()).hexdigest()
    gaps = []
    recovery_queue = []
    for league, info in leagues.items():
        dataset = datasets.get(info.get("primaryDataset"), {})
        for kind in KINDS:
            scope = dataset.get("coverage", {}).get(kind, {})
            gaps.append({"league": league, "kind": kind,
                         "status": "denominator_not_established" if kind == "result" else "completeness_not_measured",
                         "missingGames": None,
                         "action": "establish independently sourced expected-game index" if kind == "result" else
                                   "audit game identities, participants and metric availability; presence alone is insufficient"})
    for dataset_id, dataset in datasets.items():
        for row in dataset["seasons"]:
            for kind, key in (("player_rows", "gamesWithPlayerRows"), ("team_rows", "gamesWithTeamRows")):
                games, present = row["reportedGameRecords"], row[key]
                if games is not None and present is not None and games > present:
                    recovery_queue.append({"dataset": dataset_id, "year": row["year"], "kind": kind,
                        "reportedGamesWithoutRows": games-present,
                        "basis": "known existing game index; source manifest reports absence of rows",
                        "action": "identify exact game IDs and recheck legitimate source releases before documentary research"})
    recovery_queue.sort(key=lambda r: (-r["reportedGamesWithoutRows"], r["dataset"], r["year"], r["kind"]))
    out = {"schema": 1, "source": "historical-data/encyclopedia-catalog.json",
           "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
           "policy": "Null means unknown. Manifest claims are not source-row verification. Supplemental and individual archives are never added to the primary count. A source row does not establish a complete box score. Artifact creation does not establish production integration.",
           "repository": repository_state(root), "inputFingerprint": fingerprint,
           "catalogContentSha256": catalog_hash,
           "catalogedLeagueCount": sum(info.get("status") != "missing_catalog_entry" for info in leagues.values()),
           "reportedPrimaryGameRecords": primary_sum, "knownHistoricalUniverse": None,
           "deduplicatedUnionOfAllDatasets": None, "overallHistoricalCompleteness": None,
           "leagues": leagues, "datasets": datasets, "evidence": evidence,
           "gaps": gaps,
           "recoveryQueue": recovery_queue,
           "recoveryPriorityPolicy": "Known source-row gaps before unknown-universe gaps; sorted by missing-row game count. This is an operational order, not a statistical probability of recovery.",
           "stagedAcquisitions": staged,
           "committedDocumentaryRelease": release,
           "inspectedObservationImport": observation_build,
           "unmeasuredDimensions": ["verified final-game counts", "complete versus partial boxes",
               "per-player, per-team and per-metric missing fields", "confidence-classified observations",
               "unresolved identities", "conflicting sources", "historical conference membership"],
           "artifactOnlyAcquisitions": [{"id": "national-association-1871-1872-1874",
               "workflow": ".github/workflows/acquire-national-association-boxscores.yml",
               "artifact": "national-association-source-and-identity-audit",
               "repositoryIntegration": "not_in_catalog", "productionIntegration": "not_verified",
               "games": None, "playerSourceRecords": None,
               "note": "Workflow code has 537-game and 21,168-source-record assertions; counts require actual successful run outputs and are not added here."}]}
    for entry in staged:
        if entry["id"] == "national-association-1871-1872-1874":
            out["artifactOnlyAcquisitions"][0].update({
                "games": entry["games"], "playerSourceRecords": entry["playerSourceRecords"],
                "manifestSha256": entry["manifestSha256"],
                "note": "Actual normalized manifest inspected. These games overlap the existing result spine and are not added to primary totals. Database and production integration remain separate."})
    if release:
        out["artifactOnlyAcquisitions"] = []
    if previous:
        old = previous.get("reportedPrimaryGameRecords")
        out["changesSincePrevious"] = {"inputsChanged": fingerprint != previous.get("inputFingerprint"),
            "reportedPrimaryGameRecordsDelta": primary_sum-old if old is not None and primary_sum is not None else None}
    return out


def markdown(audit):
    lines = ["# Sports Encyclopedia coverage audit", "",
             f"Reported primary game records: **{audit['reportedPrimaryGameRecords']:,}**. This is a sum of seven catalog manifest claims, not a deduplicated all-source universe or an independently recounted set of final games.", "",
             "The historical-game universe is not yet established. Overall completeness, confidence-classified observation totals across all seven leagues and complete box-score counts remain unknown. No supplemental records have been added to the primary count.", "",
             "| League | Game records | Years | Games with player rows (reported known sum) | Games with team rows (reported known sum) | Complete boxes |", "|---|---:|---|---:|---:|---|"]
    def show(value): return f"{value:,}" if value is not None else "Unknown"
    for league, info in audit["leagues"].items():
        d = audit["datasets"].get(info.get("primaryDataset"))
        if not d:
            continue
        lines.append(f"| {league} | {show(d['reportedGameRecords'])} | {d['firstYear']}–{d['lastYear']} | {show(d['coverage']['player_box']['rowPresence']['reportedKnownSum'])} | {show(d['coverage']['team_box']['rowPresence']['reportedKnownSum'])} | Unknown |")
    lines += ["", "These row-presence counts apply only to listed seasons and fields. They do not certify every participant or every statistic, and they do not imply team boxes can be reconstructed by summing player rows.", "",
              "## Separate and overlapping archives", "",
              "| Dataset | Game records | Games with player rows | Added to primary total |", "|---|---:|---:|---|"]
    for name, d in audit["datasets"].items():
        if d["isSupplemental"]:
            lines.append(f"| {name} | {show(d['reportedGameRecords'])} | {show(d['coverage']['player_box']['rowPresence']['reportedKnownSum'])} | No |")
    release = audit.get("committedDocumentaryRelease")
    if release:
        lines += ["", f"The documentary release is persisted under `{release['manifest']}` with {release['memberCount']:,} compressed members and a read-only data adapter. The release manifest and both compressed source manifests were hashed and reconciled. Production integration and official-record eligibility remain disabled; the coverage audit does not recount the remaining compressed members."]
    else:
        lines += ["", "National Association acquisition is uploaded as a workflow artifact. It is absent from the catalog. The acquisition code's assertions do not by themselves establish current acquired counts or production integration."]
    if audit.get("stagedAcquisitions"):
        lines += ["", "## Inspected documentary acquisitions", ""]
        for entry in audit["stagedAcquisitions"]:
            if entry["kind"] == "historical_gamebook":
                lines.append(f"- National Association: {show(entry['games'])} gamebooks with {show(entry['playerSourceRecords'])} batting, pitching and fielding source records; {show(entry['scoreConflictRecords'])} run-total conflict records. Complete starting-lineup sets: {show(entry['gamesWithCompleteStartingLineups'])}; without complete sets: {show(entry['gamesWithoutCompleteStartingLineups'])}. Full box-score completeness remains unknown.")
            elif entry["kind"] == "transactions":
                lines.append(f"- Historical transactions ({entry['years'][0]}–{entry['years'][1]}): {entry['sourceRows']:,} source rows, {entry['distinctTransactionGroups']:,} distinct deal groups and {entry['sourcePlayerIds']:,} source player IDs; {entry['unresolvedNameRows']:,} unresolved-name rows, {entry['invalidDateRows']:,} invalid date and {entry['duplicateExactSourceRows']:,} exact duplicate row. Transactions contribute no game coverage.")
        lines += ["", "These source manifests were inspected and hashed. Persisted documentary records remain separate from primary result totals, official statistics and production profiles."]
    imported = audit.get("inspectedObservationImport")
    if imported:
        counts = imported["counts"]
        classified = imported["classificationCounts"]
        lines += ["", "## Inspected observation database build", "",
            f"`{imported['report']}` reports {show(counts.get('games'))} National Association games, {show(counts.get('players'))} source players, {show(counts.get('teams'))} source teams and {show(counts.get('metrics'))} metrics. Its source confidence classifications contain {show(classified.get('verified'))} verified-source observations and {show(classified.get('unavailable'))} unavailable observations. Selected game observations: {show(counts.get('selectedObservations'))} player and {show(counts.get('selectedTeamObservations'))} team observations. AI estimates: {show(counts.get('aiEstimatedObservations'))}.", "",
            f"These are scoped build-report counts, not a seven-league recount or official historical totals. Metadata fields remain separate from statistical observations. Reported database integrity: {imported.get('reportedDatabaseIntegrity')}; foreign-key check: {imported.get('reportedForeignKeyCheck')}. Official counting enabled: {str(imported.get('officialCountingEnabled')).lower()}; production integrated: {str(imported.get('productionIntegrated')).lower()}. Source verification does not establish official-record eligibility."]
    lines += ["",
              "## Integration and remaining work", "",
              "The audit reads small manifests and records their hashes. It does not recount archive shards. Workflow artifacts, committed JSON archives, database ingestion and production use are separate acceptance gates.", "",
              "1. Establish independently documented expected-game indexes by league, season and phase; retain unknown denominators for incomplete eras.",
              "2. Reconcile exact game and player IDs across archives before counting unions. Preserve doubleheaders, historical league membership and official eligibility.",
              "3. Audit complete participant sets and metric availability per game; report complete boxes separately from any-row presence.",
              "4. Apply observation confidence and reconstruction review gates at database ingestion. Estimate counts and verified counts remain separate.",
              "5. Verify controller/database consumption and production deployment independently of workflow success.", "",
              "Reproduce with `python3 scripts/audit-encyclopedia-coverage.py`. The persisted documentary release and observation import report are detected automatically using repository-relative paths. For acquisitions not yet packaged, supply `--staged-manifest national-association-normalized/manifest.json --staged-manifest retrosheet-transactions/manifest.json` (these two locations are also auto-detected at repository root). Counts are reported only when actual evidence is available. Use `--previous previous-audit.json` to report incremental input/count changes. All dates/years retain their source season convention.", ""]
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--catalog", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--previous", type=Path)
    parser.add_argument("--staged-manifest", type=Path, action="append", default=[])
    args = parser.parse_args()
    catalog_path = args.catalog or args.root / "historical-data/encyclopedia-catalog.json"
    staged = args.staged_manifest or [path for path in
        (args.root / "national-association-normalized/manifest.json", args.root / "retrosheet-transactions/manifest.json")
        if path.is_file()]
    audit = build_audit(read(catalog_path), args.root, read(args.previous) if args.previous else None, staged)
    output = args.output or args.root / "historical-data/coverage-audit.json"
    report = args.report or args.root / "docs/encyclopedia-coverage-report.md"
    output.parent.mkdir(parents=True, exist_ok=True)
    report.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(audit, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    report.write_text(markdown(audit), encoding="utf-8")
    print(json.dumps({"reportedPrimaryGameRecords": audit["reportedPrimaryGameRecords"],
                      "knownHistoricalUniverse": None, "datasets": len(audit["datasets"]),
                      "productionIntegration": audit["repository"]["productionIntegration"]}))


if __name__ == "__main__":
    main()
