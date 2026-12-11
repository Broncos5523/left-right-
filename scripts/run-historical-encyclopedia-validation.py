#!/usr/bin/env python3
"""Reproduce the historical development evidence without touching production.

A successful build means the checks and reports ran, never that historical
coverage or production promotion passed. The resulting report carries that gate.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT=Path(__file__).resolve().parents[1]


def execute(arguments, *, allowed=(0,)):
    result=subprocess.run(arguments,cwd=ROOT,capture_output=True,text=True)
    if result.returncode not in allowed:
        print(result.stdout[-6000:]);print(result.stderr[-6000:],file=sys.stderr)
        raise RuntimeError('Validation stage failed: '+' '.join(arguments))
    tail=(result.stdout+'\n'+result.stderr).strip().splitlines()[-8:]
    return {'command':arguments,'exitCode':result.returncode,'summary':tail}


def run(output, build_database=False):
    output=Path(output).resolve();output.mkdir(parents=True,exist_ok=True)
    steps=[];python=sys.executable
    steps.append(execute([python,'-m','unittest','discover','-s','tests','-p','test_*.py']))
    steps.append(execute([python,'scripts/test-historical-reconstruction-schema.py']))
    steps.append(execute([python,'scripts/test-historical-observation-import.py']))
    steps.append(execute(['node','scripts/test-encyclopedia-documentary.mjs']))
    steps.append(execute([python,'scripts/verify-historical-documentary-release.py','--unpack',str(output/'sources')]))
    benchmark=output/'reconstruction-validation.json'
    steps.append(execute([python,'scripts/validate-historical-reconstruction.py','--output',str(benchmark)],allowed=(0,1)))
    validation=json.loads(benchmark.read_text())
    if validation['acceptanceStatus'] not in ('bounded_sample_validated','source_integrity_blocked'):
        raise RuntimeError('Unexpected reconstruction error: see raw validation report')
    if validation['acceptanceStatus']=='source_integrity_blocked' and steps[-1]['exitCode']!=1:
        raise RuntimeError('Historical source quality failure did not fail its promotion gate')
    nfl_report=output/'nfl-bounds-validation.json'
    steps.append(execute([python,'scripts/validate-historical-nfl-bounds.py','--output',str(nfl_report)]))
    nfl_validation=json.loads(nfl_report.read_text())
    if nfl_validation['acceptanceStatus']!='narrow_bounds_sample_validated':
        raise RuntimeError('Narrow NFL bounds validation failed')
    consistency=output/'source-consistency-audit.json'
    steps.append(execute([python,'scripts/audit-historical-stat-consistency.py',
        'tests/fixtures/historical-reconstruction-source-sample.json',
        '--output',str(consistency),'--quarantine',str(output/'source-conflicts.jsonl')]))
    consistency_report=json.loads(consistency.read_text())
    if consistency_report['counts'].get('conflicting',0)!=validation['sourceIntegrity']['conflictingSourceRecords']:
        raise RuntimeError('Independent source-consistency and benchmark conflict counts disagree')
    steps.append(execute([python,'scripts/audit-encyclopedia-coverage.py',
                          '--output',str(output/'coverage-audit.json'),'--report',str(output/'coverage-report.md')]))
    if build_database:
        database=output/'historical-na.sqlite';report=output/'observation-import-report.json'
        steps.append(execute([python,'scripts/import-historical-observations.py',
            '--input',str(output/'sources/national-association-normalized'),
            '--output',str(database),'--report',str(report),'--replace',
            '--reviewer','Codex source-document review',
            '--source-review-evidence','docs/historical-observation-database.md; docs/historical-acquisition-register.md']))
        archive=output/'historical-na.sqlite.zip'
        with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            z.write(database,database.name)
        database.unlink()
    fixture=ROOT/'tests/fixtures/historical-reconstruction-source-sample.json'
    out={'schema':1,'generatedAt':datetime.now(timezone.utc).isoformat(),
         'developmentValidation':'executed_with_explicit_source_quality_blocker',
         'productionDeploymentAllowed':False,'productionModified':False,
         'allSevenSportsHistoricalValidationComplete':False,
         'fixtureSha256':hashlib.sha256(fixture.read_bytes()).hexdigest(),
         'historicalSourceAcceptance':validation['acceptanceStatus'],
         'exactRecovery':validation['exactRecovery'],
         'narrowNFLBoundsValidation':{k:nfl_validation[k] for k in ('acceptanceStatus','qualifyingRows','exactRecovery','overallNFLRecoveryRate','allSevenSportHistoricalValidationComplete')},
         'steps':steps,
         'blockingIssues':['Contradictory NBA rebound observations in the unfiltered historical benchmark',
                           'NFL lacks a qualifying independent historical holdout in the selected fixture',
                           'Full historical universes and complete-box-score denominators remain unknown',
                           'Controller consumption and production integration require separate verification'],
         'policy':'Estimates and unreviewed reconstruction candidates never enter official records. Build success is distinct from production acceptance.'}
    (output/'validation-summary.json').write_text(json.dumps(out,indent=2)+'\n')
    print(json.dumps({k:out[k] for k in ('developmentValidation','historicalSourceAcceptance','productionDeploymentAllowed')}))
    return out


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output',type=Path,default=ROOT/'encyclopedia-verification')
    p.add_argument('--build-database',action='store_true')
    a=p.parse_args();run(a.output,a.build_database)


if __name__=='__main__':main()
