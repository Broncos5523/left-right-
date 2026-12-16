# Upper TV corrections: verification and installation

This is a production-candidate branch, not a production deployment. No controller settings, assignments, Harmony configuration, approved scene artwork, locked sports receivers, or TVs were changed.

## Automated checks passed

- 14 checks passed across the combined run and the additional forwarding test in Node and Chromium against isolated fixtures: shot geometry and classification; NBA, WNBA, and NCAA receiver polling, black backgrounds, stable portraits and individual substitutions; gateway follow overlay, iframe persistence, outage and reconnection; no-write routing and installer preflight.
- Eight additional existing locked scene artwork/controller contract tests passed from the approved staging checkpoint. The routing regression covers both upper sides, seven sports, the six scene choices, and the paired GTA check. This is not evidence of a live controller write.
- ESPN event 401921737 reported three 3-point makes by Xavion Staton: 19:45 at (49,5), 17:54 at (3,1), and 6:12 at (8,19). The [ESPN summary](https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=401921737) and official Pac-12 play-by-play agree on the classification. The validated rim-relative transform plots all three beyond the [NCAA arc](https://www.ncaa.org/championships/playing-rules/mens-basketball-playing-rules/) without moving any coordinates. Verified conflicting locations are withheld, not corrected by hand.

## One-command gateway installation

Run on the existing Node.js gateway computer that owns 192.168.4.27 (Node 22 recommended). Keep the Fire Stick’s existing `http://192.168.4.27:8794/follow.html` URL. This downloads and checks two pinned files, backs up its previous managed copy, and runs the new gateway in the foreground. If the port is busy, it stops without installing or killing anything. Stop only the previous known gateway before retrying; do not stop Harmony. Keep the terminal running. Restart persistence is unchanged/not installed.

Run with ` --dry-run` appended first if you want a no-write checksum/syntax preflight. The command opts in to forwarding the other sports and entertainment scenes to the existing approved HTTPS receiver; NBA, WNBA and NCAA remain on the corrected same-origin basketball route. Omit the final ` -- --integrated` for basketball-only.

```sh
node -e "const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');(async()=>{const r=await fetch('https://raw.githubusercontent.com/Broncos5523/left-right-/ab6ac3804b6d987936e1f49be4f6c650f99a6371/install-upper-tv-gateway.cjs',{redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Installer HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());if(crypto.createHash('sha256').update(b).digest('hex')!=='499ca7f14ba6cfafbd799ec0b0c587363fc02350f181e9afb4a66b055d9609a1')throw Error('Installer checksum mismatch');const d=fs.mkdtempSync(p.join(os.tmpdir(),'upper-tv-install-'));try{const f=p.join(d,'install.cjs');fs.writeFileSync(f,b,{flag:'wx'});const x=cp.spawnSync(process.execPath,[f,'ab6ac3804b6d987936e1f49be4f6c650f99a6371','9e818658096aa5ac224270f40bb2b77449053c77','b45d93304ef16a098308e786cd957a03ccbb56e191293068d79cc5618357d823',...process.argv.slice(1)],{stdio:'inherit'});if(x.error)throw x.error;process.exitCode=x.status==null?1:x.status}finally{fs.rmSync(d,{recursive:true,force:true})}})().catch(e=>{console.error(e.message);process.exitCode=1})" -- --integrated
```

## Remaining limits

- Chromium verified the actual gateway’s redirect destination, seven routes in the unchanged wrapper and all six right-side scene files (original file hash and image dimensions), with upstream calls and sports renderer output mocked. The non-basketball route uses the existing HTTPS receiver and is not a same-origin LAN fallback. No physical Silk or live upstream acceptance of the extension is claimed.
- No live ESPN game, Firebase credentials/assignments, physical Silk playback, takeover timing, or local laptop installation was exercised using this candidate. The approved wrapper and its silent FX configuration are untouched.

Pinned gateway package: `ab6ac3804b6d987936e1f49be4f6c650f99a6371`. Pinned corrected basketball receiver: `9e818658096aa5ac224270f40bb2b77449053c77`.
