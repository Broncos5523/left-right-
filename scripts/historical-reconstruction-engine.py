#!/usr/bin/env python3
"""HSRE v1: exact additive reconstruction; never invent participation or values."""
from fractions import Fraction
import json
from pathlib import Path

def solve(variables, equations):
    """Variables: id -> {value, lower, upper, evidence, eligible}.
    Equations: {terms: {id: integer coefficient}, total: int, evidence, scopeVerified}.
    Only source-verified closed scopes may enter the system.
    Return exact uniquely implied values or unresolved, never guesses.
    """
    if not variables or not equations:
        return {"status":"insufficient_evidence","values":{}}
    if any(not v.get("eligible") or not v.get("evidence") for v in variables.values()):
        return {"status":"insufficient_evidence","values":{}}
    if any(not e.get("scopeVerified") or not e.get("evidence") for e in equations):
        return {"status":"insufficient_evidence","values":{}}
    def integer(v): return type(v) is int
    known={k:v["value"] for k,v in variables.items() if v.get("value") is not None}
    unknown=[k for k in variables if k not in known]
    def in_bounds(k,x):
        v=variables[k]
        return (v.get("lower") is None or x>=v["lower"]) and (v.get("upper") is None or x<=v["upper"])
    if any(not integer(x) or not in_bounds(k,x) for k,x in known.items()):
        return {"status":"conflict","values":{}}
    rows=[]
    for e in equations:
        terms=e["terms"]
        if not terms or not set(terms)<=set(variables) or not integer(e["total"]) or not all(integer(x) for x in terms.values()):
            raise ValueError("invalid equation")
        rows.append([Fraction(terms.get(k,0)) for k in unknown]+[Fraction(e["total"]-sum(terms.get(k,0)*x for k,x in known.items()))])
    # Exact rational reduced row echelon form; no floating point tolerance.
    pivot=0
    for col in range(len(unknown)):
        found=next((i for i in range(pivot,len(rows)) if rows[i][col]),None)
        if found is None:continue
        rows[pivot],rows[found]=rows[found],rows[pivot]
        scale=rows[pivot][col];rows[pivot]=[x/scale for x in rows[pivot]]
        for i,r in enumerate(rows):
            if i!=pivot and r[col]:
                f=r[col];rows[i]=[x-f*y for x,y in zip(r,rows[pivot])]
        pivot+=1
    if any(not any(r[:-1]) and r[-1] for r in rows):
        return {"status":"conflict","values":{}}
    # Conservative: when free variables remain, do not certify a partial
    # solution without proving integer feasibility of the whole system.
    if pivot<len(unknown):
        return {"status":"underdetermined","values":{},"unresolved":unknown}
    result={}
    for i,k in enumerate(unknown):
        x=next(r[-1] for r in rows if r[i]==1 and sum(bool(t) for t in r[:-1])==1)
        if x.denominator!=1 or not in_bounds(k,int(x)):
            return {"status":"conflict","values":{}}
        result[k]={"value":int(x),"classification":"mathematically_reconstructed","evidence":[e["evidence"] for e in equations],"eligibleForOfficialRecords":False,"reviewRequired":True}
    return {"status":"exact" if result else "already_observed","values":result}

def team_points_holdout(game_id,team_id,points,total,source):
    """Blind-test one value against an independent schedule total.
    Original completeness is checked by the caller before withholding."""
    target=sorted(points)[0]
    variables={k:{"value":None if k==target else v,"lower":0,"eligible":True,"evidence":source+"#"+game_id+":"+team_id+":"+k} for k,v in points.items()}
    result=solve(variables,[{"terms":dict.fromkeys(points,1),"total":total,"scopeVerified":True,"evidence":source+"#"+game_id+":"+team_id+":final-score"}])
    return result,target

def main():
    import argparse
    p=argparse.ArgumentParser()
    p.add_argument("input",type=Path);p.add_argument("output",type=Path);args=p.parse_args()
    data=json.loads(args.input.read_text())
    result=solve(data["variables"],data["equations"])
    args.output.write_text(json.dumps(result,indent=2)+"\n")
if __name__=="__main__":main()
